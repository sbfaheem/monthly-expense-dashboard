// src/utils/expenseImportEngine.js
// Deterministic reconciliation, diffing, math cross-check, chunked atomic Firestore writes, and 1-click rollback.

import { collection, doc, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import { sanitizeExpenseName } from './normalizeExpense'
import { sanitizeText } from './expenseSheetParser'

export const ROLLBACK_STORAGE_KEY = 'admin_last_expense_import_rollback'
const MAX_BATCH_OPS = 450 // Safe margin under Firestore's 500-write batch limit

/**
 * Normalizes an item name into a stable matching key across existing DB & staged imports
 */
export function normalizeMatchKey(name) {
  return sanitizeExpenseName(String(name || ''))
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Computes simple token-overlap similarity (0..1) for close-match warnings
 */
function tokenSimilarity(keyA, keyB) {
  if (!keyA || !keyB) return 0
  if (keyA === keyB) return 1
  const setA = new Set(keyA.split(' ').filter((w) => w.length >= 2))
  const setB = new Set(keyB.split(' ').filter((w) => w.length >= 2))
  if (!setA.size || !setB.size) return 0
  let overlap = 0
  for (const token of setA) {
    if (setB.has(token)) overlap++
  }
  return overlap / Math.max(setA.size, setB.size)
}

/**
 * Computes deterministic diff statuses & KPI summary for staged rows vs existing Firestore month rows
 */
export function computeImportDiff({
  stagedItems = [],
  existingExpenses = [],
  targetMonthKey,
  importMode = 'merge',
}) {
  const monthExisting = (existingExpenses || []).filter((e) => e.month === targetMonthKey)
  const existingMonthTotal = monthExisting.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

  const seenInFile = new Map()
  const usedExistingIds = new Set()

  let newCount = 0
  let updateCount = 0
  let unchangedCount = 0
  let checkCount = 0
  let duplicateInFileCount = 0

  const rows = stagedItems.map((item) => {
    const matchKey = normalizeMatchKey(item.name)
    const countSeen = (seenInFile.get(matchKey) || 0) + 1
    seenInFile.set(matchKey, countSeen)
    const inFileDuplicate = Boolean(matchKey && countSeen > 1)
    if (inFileDuplicate) duplicateInFileCount++

    const amount = Number(item.amount)
    const hasValidAmount = Number.isFinite(amount) && amount > 0
    const sanitizedName = sanitizeText(item.name, 100)
    const hasValidName = sanitizedName.length >= 1

    let existingMatch = null
    let closeMatchCandidate = null

    if (importMode === 'merge' && matchKey) {
      // Exact normalized match first (ignoring already-consumed docs)
      existingMatch = monthExisting.find(
        (ex) => !usedExistingIds.has(ex.id) && normalizeMatchKey(ex.name) === matchKey
      ) || null

      if (existingMatch) {
        usedExistingIds.add(existingMatch.id)
      } else {
        // Close match warning hint
        let bestSim = 0
        for (const ex of monthExisting) {
          if (usedExistingIds.has(ex.id)) continue
          const sim = tokenSimilarity(matchKey, normalizeMatchKey(ex.name))
          if (sim >= 0.6 && sim > bestSim) {
            bestSim = sim
            closeMatchCandidate = ex
          }
        }
      }
    }

    const rowWarnings = Array.isArray(item.warnings) ? [...item.warnings] : []
    if (inFileDuplicate && !rowWarnings.includes('Duplicate item name in uploaded file')) {
      rowWarnings.push('Duplicate item name in uploaded file')
    }
    if (closeMatchCandidate && !rowWarnings.some((w) => w.startsWith('Similar to existing'))) {
      rowWarnings.push(`Similar to existing: "${closeMatchCandidate.name}" (PKR ${Number(closeMatchCandidate.amount).toLocaleString('en-PK')})`)
    }

    let status = 'NEW'
    let deltaAmount = hasValidAmount ? amount : 0
    const changes = []

    if (!hasValidAmount || !hasValidName || item.confidence === 'low' || inFileDuplicate) {
      status = 'CHECK'
      checkCount++
    } else if (existingMatch) {
      const prevAmount = Number(existingMatch.amount || 0)
      const prevCat = String(existingMatch.category || '').trim()
      const prevDesc = String(existingMatch.description || '').trim()
      const nextCat = String(item.category || '').trim()
      const nextDesc = String(item.description || '').trim()

      if (Math.abs(amount - prevAmount) > 0.001) changes.push('amount')
      if (prevCat && nextCat && prevCat.toLowerCase() !== nextCat.toLowerCase()) changes.push('category')
      if (nextDesc && nextDesc !== prevDesc) changes.push('description')

      deltaAmount = amount - prevAmount

      if (changes.length === 0) {
        status = 'UNCHANGED'
        unchangedCount++
      } else {
        status = 'UPDATE'
        updateCount++
      }
    } else {
      status = 'NEW'
      newCount++
    }

    // Preserve user's explicit include checkbox if already toggled; otherwise smart default
    const defaultIncluded =
      hasValidAmount && hasValidName && status !== 'UNCHANGED'
    const included =
      typeof item.included === 'boolean'
        ? hasValidAmount && hasValidName && item.included
        : defaultIncluded

    return {
      ...item,
      name: sanitizedName,
      amount: hasValidAmount ? amount : item.amount,
      warnings: rowWarnings,
      inFileDuplicate,
      existingMatch,
      closeMatchCandidate,
      changes,
      deltaAmount,
      status,
      included,
    }
  })

  const includedRows = rows.filter((r) => r.included && Number.isFinite(Number(r.amount)) && Number(r.amount) > 0)
  const includedSum = includedRows.reduce((sum, r) => sum + Number(r.amount), 0)

  let projectedMonthTotal = 0
  if (importMode === 'replace') {
    projectedMonthTotal = includedSum
  } else {
    // Existing month total + net delta from included UPDATE rows + full amount of included NEW/unmatched CHECK rows
    let deltaFromMerge = 0
    for (const r of includedRows) {
      if (r.existingMatch) {
        deltaFromMerge += Number(r.amount) - Number(r.existingMatch.amount || 0)
      } else {
        deltaFromMerge += Number(r.amount)
      }
    }
    projectedMonthTotal = existingMonthTotal + deltaFromMerge
  }

  return {
    rows,
    stats: {
      totalRows: rows.length,
      newCount,
      updateCount,
      unchangedCount,
      checkCount,
      duplicateInFileCount,
      includedCount: includedRows.length,
      includedSum,
      existingMonthCount: monthExisting.length,
      existingMonthTotal,
      projectedMonthTotal,
      deleteCountInReplace: importMode === 'replace' ? monthExisting.length : 0,
    },
  }
}

/**
 * Strictly validates an expense payload against firestore.rules constraints before writing
 */
export function validateExpensePayloadForFirestore(item, targetMonthKey) {
  const name = sanitizeText(item.name, 100)
  const amount = Number(item.amount)
  const month = sanitizeText(targetMonthKey, 50)
  const category = sanitizeText(item.category || 'Miscellaneous', 40)
  const date = sanitizeText(item.date || '', 20)
  const description = sanitizeText(item.description || '', 240)

  if (!name || name.length < 1 || name.length > 100) {
    throw new Error(`Invalid expense name length: "${name}"`)
  }
  if (/<script|javascript:/i.test(name)) {
    throw new Error(`Unsafe expense name detected: "${name}"`)
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Invalid expense amount for "${name}": ${item.amount}`)
  }
  if (!month || month.length < 3 || month.length > 50 || /<script|javascript:/i.test(month)) {
    throw new Error(`Invalid month key: "${month}"`)
  }

  return {
    date,
    month,
    category,
    name,
    amount,
    description,
  }
}

/**
 * Saves pre-import rollback snapshot to localStorage (and returns it for download)
 */
export function saveRollbackSnapshot({
  monthKey,
  existingExpenses = [],
  existingRecord = null,
  createdExpenseIds = [],
  createdRecordId = null,
  filename = '',
  importMode = 'merge',
}) {
  const snapshot = {
    version: '1.0',
    savedAt: new Date().toISOString(),
    monthKey,
    filename,
    importMode,
    previousExpenses: existingExpenses.map((e) => ({
      id: e.id,
      date: e.date || '',
      month: e.month || monthKey,
      category: e.category || 'Miscellaneous',
      name: sanitizeText(e.name || '', 100),
      amount: Number(e.amount || 0),
      description: e.description || '',
    })),
    previousRecord: existingRecord
      ? {
          id: existingRecord.id,
          month: existingRecord.month || monthKey,
          openingBalance: Number(existingRecord.openingBalance || 0),
          monthlyCollection: Number(existingRecord.monthlyCollection || 0),
          isManualSaving: Boolean(existingRecord.isManualSaving),
          manualSaving: Number(existingRecord.manualSaving || 0),
          cctvExpense: Number(existingRecord.cctvExpense || 0),
          showCctvExpense: Boolean(existingRecord.showCctvExpense),
          note: existingRecord.note || '',
        }
      : null,
    createdExpenseIds,
    createdRecordId,
  }

  try {
    localStorage.setItem(ROLLBACK_STORAGE_KEY, JSON.stringify(snapshot))
  } catch (err) {
    console.warn('Could not persist rollback snapshot in localStorage:', err)
  }

  return snapshot
}

export function getRollbackSnapshot() {
  try {
    const raw = localStorage.getItem(ROLLBACK_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && parsed.monthKey ? parsed : null
  } catch {
    return null
  }
}

export function clearRollbackSnapshot() {
  try {
    localStorage.removeItem(ROLLBACK_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function downloadJSONFile(dataObj, filename) {
  const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/**
 * Executes chunked Firestore writeBatch operations (<= 450 ops per batch)
 */
async function executeChunkedOperations(ops, onProgress) {
  if (!ops.length) return
  const totalChunks = Math.ceil(ops.length / MAX_BATCH_OPS)
  for (let i = 0; i < totalChunks; i++) {
    const slice = ops.slice(i * MAX_BATCH_OPS, (i + 1) * MAX_BATCH_OPS)
    const batch = writeBatch(db)
    for (const op of slice) {
      if (op.type === 'set') {
        batch.set(op.ref, op.data, op.options || undefined)
      } else if (op.type === 'update') {
        batch.update(op.ref, op.data)
      } else if (op.type === 'delete') {
        batch.delete(op.ref)
      }
    }
    await batch.commit()
    if (onProgress) {
      onProgress(Math.round(((i + 1) / totalChunks) * 100))
    }
  }
}

/**
 * Atomically commits the staged expense sheet import to Firestore with rollback snapshot
 */
export async function commitImportBatch({
  monthKey,
  stagedRows = [],
  existingExpenses = [],
  existingRecord = null,
  importMode = 'merge',
  summarySync = {},
  filename = '',
  fileKind = '',
  onProgress,
}) {
  const monthExisting = (existingExpenses || []).filter((e) => e.month === monthKey)
  const includedRows = stagedRows.filter((r) => r.included)

  // Validate all payloads strictly before performing any write
  const validatedPayloads = includedRows.map((row) => ({
    row,
    payload: validateExpensePayloadForFirestore(row, monthKey),
  }))

  const ops = []
  const createdExpenseIds = []
  let addedCount = 0
  let updatedCount = 0
  let deletedCount = 0
  let skippedCount = stagedRows.length - includedRows.length

  const nowTs = Date.now()

  if (importMode === 'replace') {
    for (const oldExp of monthExisting) {
      ops.push({ type: 'delete', ref: doc(db, 'expenses', oldExp.id) })
      deletedCount++
    }
    for (const { payload } of validatedPayloads) {
      const newRef = doc(collection(db, 'expenses'))
      createdExpenseIds.push(newRef.id)
      ops.push({
        type: 'set',
        ref: newRef,
        data: { ...payload, createdAt: nowTs },
      })
      addedCount++
    }
  } else {
    // Smart Merge / Upsert
    for (const { row, payload } of validatedPayloads) {
      if (row.existingMatch && row.existingMatch.id) {
        ops.push({
          type: 'update',
          ref: doc(db, 'expenses', row.existingMatch.id),
          data: payload,
        })
        updatedCount++
      } else {
        const newRef = doc(collection(db, 'expenses'))
        createdExpenseIds.push(newRef.id)
        ops.push({
          type: 'set',
          ref: newRef,
          data: { ...payload, createdAt: nowTs },
        })
        addedCount++
      }
    }
  }

  // Optional monthly_records sync
  let recordUpdated = false
  let createdRecordId = null
  const wantsOpening = summarySync.syncOpening && Number.isFinite(Number(summarySync.openingBalance))
  const wantsCollection = summarySync.syncCollection && Number.isFinite(Number(summarySync.monthlyCollection))

  if (wantsOpening || wantsCollection) {
    const safeMonth = sanitizeText(monthKey, 50)
    if (existingRecord && existingRecord.id) {
      const recordUpdates = { month: safeMonth }
      if (wantsOpening) recordUpdates.openingBalance = Number(summarySync.openingBalance)
      if (wantsCollection) recordUpdates.monthlyCollection = Number(summarySync.monthlyCollection)
      ops.push({
        type: 'update',
        ref: doc(db, 'monthly_records', existingRecord.id),
        data: recordUpdates,
      })
    } else {
      const recRef = doc(collection(db, 'monthly_records'))
      createdRecordId = recRef.id
      ops.push({
        type: 'set',
        ref: recRef,
        data: {
          month: safeMonth,
          openingBalance: wantsOpening ? Number(summarySync.openingBalance) : 0,
          monthlyCollection: wantsCollection ? Number(summarySync.monthlyCollection) : 0,
          isManualSaving: false,
          manualSaving: 0,
          cctvExpense: 0,
          showCctvExpense: false,
          note: '',
          createdAt: nowTs,
        },
      })
    }
    recordUpdated = true
  }

  // Save rollback snapshot BEFORE committing to Firestore
  const rollbackSnapshot = saveRollbackSnapshot({
    monthKey,
    existingExpenses: monthExisting,
    existingRecord,
    createdExpenseIds,
    createdRecordId,
    filename,
    importMode,
  })

  await executeChunkedOperations(ops, onProgress)

  // Non-fatal metadata audit log (succeeds once firestore.rules includes expense_import_logs)
  let logSaved = false
  try {
    const logRef = doc(collection(db, 'expense_import_logs'))
    const logBatch = writeBatch(db)
    logBatch.set(logRef, {
      monthKey: sanitizeText(monthKey, 50),
      filename: sanitizeText(filename || 'expense-sheet', 120),
      fileKind: sanitizeText(fileKind || 'unknown', 20),
      importMode,
      addedCount,
      updatedCount,
      deletedCount,
      skippedCount,
      recordUpdated,
      timestamp: Date.now(),
    })
    await logBatch.commit()
    logSaved = true
  } catch {
    // Non-fatal if rules haven't been published yet
    logSaved = false
  }

  return {
    addedCount,
    updatedCount,
    deletedCount,
    skippedCount,
    recordUpdated,
    logSaved,
    rollbackSnapshot,
  }
}

/**
 * 1-Click Rollback restoring exact pre-import Firestore records & expenses for the snapshotted month
 */
export async function rollbackLastImport(snapshot, onProgress) {
  const snap = snapshot || getRollbackSnapshot()
  if (!snap || !snap.monthKey) {
    throw new Error('No rollback snapshot available.')
  }

  const ops = []

  // Delete newly created expense documents
  for (const newId of snap.createdExpenseIds || []) {
    if (newId) ops.push({ type: 'delete', ref: doc(db, 'expenses', newId) })
  }

  // Restore previous expenses verbatim
  for (const oldExp of snap.previousExpenses || []) {
    if (!oldExp.id) continue
    ops.push({
      type: 'set',
      ref: doc(db, 'expenses', oldExp.id),
      data: {
        date: oldExp.date || '',
        month: oldExp.month || snap.monthKey,
        category: oldExp.category || 'Miscellaneous',
        name: sanitizeText(oldExp.name || '', 100),
        amount: Number(oldExp.amount || 0),
        description: oldExp.description || '',
      },
    })
  }

  // Restore monthly_record if changed or created
  if (snap.createdRecordId) {
    ops.push({ type: 'delete', ref: doc(db, 'monthly_records', snap.createdRecordId) })
  } else if (snap.previousRecord && snap.previousRecord.id) {
    const r = snap.previousRecord
    ops.push({
      type: 'set',
      ref: doc(db, 'monthly_records', r.id),
      data: {
        month: r.month || snap.monthKey,
        openingBalance: Number(r.openingBalance || 0),
        monthlyCollection: Number(r.monthlyCollection || 0),
        isManualSaving: Boolean(r.isManualSaving),
        manualSaving: Number(r.manualSaving || 0),
        cctvExpense: Number(r.cctvExpense || 0),
        showCctvExpense: Boolean(r.showCctvExpense),
        note: r.note || '',
      },
    })
  }

  await executeChunkedOperations(ops, onProgress)
  clearRollbackSnapshot()
  return { restoredCount: (snap.previousExpenses || []).length, monthKey: snap.monthKey }
}
