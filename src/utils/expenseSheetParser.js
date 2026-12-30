// src/utils/expenseSheetParser.js
// Multi-format client-side expense sheet parser (XLSX/XLS/CSV, AI Vision, Offline OCR)
// Heavy libraries (xlsx, tesseract.js) are dynamically imported ONLY when invoked.

import { getParentCategory, sanitizeExpenseName } from './normalizeExpense'
import { compressImageToBase64 } from './receiptService'

export const ADMIN_CATEGORIES = [
  'Security',
  'Maintenance',
  'Utilities',
  'Miscellaneous',
  'Capital',
]

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export const MAX_IMPORT_FILE_SIZE = 10 * 1024 * 1024 // 10 MB

export const SUPPORTED_SPREADSHEET_EXTS = ['xlsx', 'xls', 'csv']
export const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
export const SUPPORTED_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp']
export const SUPPORTED_PDF_TYPE = 'application/pdf'

const SESSION_KEY_API = 'expense_import_gemini_key'
const SESSION_KEY_MODEL = 'expense_import_gemini_model'
const LOCAL_KEY_API = 'expense_import_gemini_device_key'
const LOCAL_KEY_MODEL = 'expense_import_gemini_device_model'
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const DEPRECATED_GEMINI_MODELS = new Set(['gemini-2.5-flash'])

/**
 * Strips any leading "models/" prefix and upgrades deprecated default model names
 */
export function normalizeGeminiModel(rawModel) {
  const cleaned = (rawModel || DEFAULT_GEMINI_MODEL).trim().replace(/^models\//i, '')
  if (!cleaned || DEPRECATED_GEMINI_MODELS.has(cleaned.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL
  }
  return cleaned
}

// Flexible English & Urdu/Roman-Urdu header aliases
export const COLUMN_ALIASES = {
  name: [
    'item', 'item name', 'name', 'description', 'particulars', 'particular',
    'expense', 'expense name', 'head', 'account head', 'detail', 'details',
    'title', 'narration', 'purpose', 'sr', 'mad',
    'تفصیل', 'نام', 'خرچہ', 'خرچ', 'مد', 'آئٹم',
  ],
  amount: [
    'amount', 'cost', 'price', 'pkr', 'rs', 'rs.', 'rupees', 'debit', 'total',
    'expense amount', 'value', 'paid', 'payment', 'net amount',
    'رقم', 'روپے', 'کل رقم', 'ادا شدہ', 'قیمت',
  ],
  category: [
    'category', 'type', 'group', 'class', 'section', 'dept', 'department',
    'کیٹیگری', 'قسم', 'شعبہ',
  ],
  date: [
    'date', 'day', 'entry date', 'voucher date', 'txn date',
    'تاریخ', 'دن',
  ],
  note: [
    'note', 'notes', 'remarks', 'remark', 'comment', 'comments', 'memo', 'ref',
    'نوٹ', 'ریمارکس', 'وضاحت',
  ],
}

const SUMMARY_KEYWORDS = [
  { key: 'openingBalance', patterns: [/\bopening\s*(bal|balance)?\b/i, /\bprevious\s*bal(ance)?\b/i, /\bb\/f\b/i, /افتتاحی/, /سابقہ بیلنس/] },
  { key: 'monthlyCollection', patterns: [/\bmonthly\s*collection\b/i, /\btotal\s*collection\b/i, /\breceipts?\s*total\b/i, /\bcollection\b/i, /کلیکشن/, /وصولی/, /جمع شدہ/] },
  { key: 'closingBalance', patterns: [/\bclosing\s*(bal|balance)?\b/i, /\bc\/f\b/i, /\bending\s*balance\b/i, /اختتامی/, /موجودہ بیلنس/] },
  { key: 'netCashFlow', patterns: [/\bnet\s*cash\s*flow\b/i, /\bsurplus\s*\/?\s*deficit\b/i, /\b(total|current|net)\s*(deficit|surplus|saving)\b/i, /خالص بچت/] },
  { key: 'saving', patterns: [/\btotal\s*saving\b/i, /\bsaving\b/i, /بچت/] },
  { key: 'statedTotalExpense', patterns: [/\bgrand\s*total\b/i, /\btotal\s*exp(ense|enses)?\b/i, /\bsub\s*-?\s*total\b/i, /^\s*total\b/i, /\btotal\s*amount\b/i, /کل خرچ/, /مجموعی خرچ/, /میزان/, /ٹوٹل/] },
]

// Convert Urdu/Arabic-Indic numerals to Western digits
const DIGIT_MAP = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
}

function normalizeDigits(str) {
  return String(str || '').replace(/[۰-۹٠-٩]/g, (ch) => DIGIT_MAP[ch] || ch)
}

/**
 * Validates file type and size before parsing
 */
export function validateImportFile(file) {
  if (!file) return { ok: false, error: 'No file selected.' }
  if (file.size > MAX_IMPORT_FILE_SIZE) {
    return { ok: false, error: `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max allowed is 10 MB.` }
  }
  const name = (file.name || '').toLowerCase()
  const ext = name.includes('.') ? name.split('.').pop() : ''
  const mime = (file.type || '').toLowerCase()

  if (SUPPORTED_SPREADSHEET_EXTS.includes(ext)) {
    return { ok: true, kind: 'spreadsheet', ext }
  }
  if (SUPPORTED_IMAGE_TYPES.includes(mime) || SUPPORTED_IMAGE_EXTS.includes(ext)) {
    return { ok: true, kind: 'image', ext: ext || 'jpg' }
  }
  if (mime === SUPPORTED_PDF_TYPE || ext === 'pdf') {
    return { ok: true, kind: 'pdf', ext: 'pdf' }
  }
  return {
    ok: false,
    error: `Unsupported file type (.${ext || 'unknown'}). Upload .xlsx, .xls, .csv, .jpg, .png, .webp, or .pdf.`,
  }
}

/**
 * Sanitizes string values strictly to satisfy firestore.rules (no <script or javascript:)
 */
export function sanitizeText(val, maxLen = 100) {
  if (val === null || val === undefined) return ''
  let s = String(val)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length > maxLen) {
    s = s.slice(0, maxLen).trim()
  }
  return s
}

/**
 * Parses monetary strings like "Rs. 12,500/-", "PKR 4,000", "۱۲,۵۰۰" -> finite number
 */
export function parseAmount(val) {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.round(val * 100) / 100 : null
  }
  if (val === null || val === undefined) return null
  let s = normalizeDigits(String(val)).trim()
  if (!s) return null

  const isNegative = /^\(.*\)$/.test(s) || /^-\s*\d/.test(s)
  s = s
    .replace(/PKR|RS\.?|RUPEES|روپے|\/-|\s+/gi, '')
    .replace(/[(),]/g, '')
    .replace(/^[+−-]/, '')

  if (!s || !/^\d+(\.\d+)?$/.test(s)) {
    const match = s.match(/\d+(?:\.\d+)?/)
    if (!match) return null
    const num = Number(match[0])
    if (!Number.isFinite(num)) return null
    return isNegative ? -Math.round(num * 100) / 100 : Math.round(num * 100) / 100
  }

  const num = Number(s)
  if (!Number.isFinite(num)) return null
  return isNegative ? -Math.round(num * 100) / 100 : Math.round(num * 100) / 100
}

/**
 * Maps arbitrary category names or item names to the Admin Panel's 5 exact categories
 */
export function normalizeCategory(rawCat, itemName = '') {
  const c = String(rawCat || '').trim().toLowerCase()
  if (ADMIN_CATEGORIES.some((ac) => ac.toLowerCase() === c)) {
    return ADMIN_CATEGORIES.find((ac) => ac.toLowerCase() === c)
  }
  if (c.includes('secur') || c.includes('guard') || c.includes('payroll') || c.includes('salar') || c.includes('سیکیورٹی') || c.includes('تنخواہ')) {
    return 'Security'
  }
  if (c.includes('cap') || c.includes('cctv') || c.includes('camera') || c.includes('asset') || c.includes('furnit') || c.includes('fan')) {
    return 'Capital'
  }
  if (c.includes('util') || c.includes('electr') || c.includes('water') || c.includes('tanker') || c.includes('power') || c.includes('پانی') || c.includes('بجلی')) {
    return 'Utilities'
  }
  if (c.includes('maint') || c.includes('repair') || c.includes('hardw') || c.includes('suppl') || c.includes('sweep') || c.includes('jharo') || c.includes('clean') || c.includes('مرمت') || c.includes('صفائی')) {
    return 'Maintenance'
  }
  if (c.includes('misc') || c.includes('event') || c.includes('other') || c.includes('متفرق')) {
    return 'Miscellaneous'
  }

  // Fallback: infer from item name via normalizeExpense parent category mapping
  const parent = getParentCategory(itemName || '', '')
  if (parent === 'Salaries & Payroll') return 'Security'
  if (parent === 'Capital Expenditures (CapEx)') return 'Capital'
  if (parent === 'Electrical & Infrastructure') return 'Utilities'
  if (parent === 'Supplies & Hardware') return 'Maintenance'

  const lowerName = String(itemName || '').toLowerCase()
  if (lowerName.includes('water') || lowerName.includes('tanker') || lowerName.includes('electric') || lowerName.includes('bulb') || lowerName.includes('k-electric') || lowerName.includes('gas')) {
    return 'Utilities'
  }
  if (lowerName.includes('security') || lowerName.includes('guard') || lowerName.includes('salary') || lowerName.includes('sweeper')) {
    return 'Security'
  }
  if (lowerName.includes('cctv') || lowerName.includes('camera') || lowerName.includes('fan') || lowerName.includes('chair') || lowerName.includes('shed')) {
    return 'Capital'
  }
  if (lowerName.includes('repair') || lowerName.includes('welder') || lowerName.includes('painter') || lowerName.includes('lock') || lowerName.includes('cover') || lowerName.includes('jharo') || lowerName.includes('uniform')) {
    return 'Maintenance'
  }
  return 'Miscellaneous'
}

/**
 * Formats YYYY-MM-DD inside the selected target month/year as a safe default
 */
export function buildDefaultMonthDate(targetMonth, targetYear) {
  const mIdx = MONTHS.indexOf(targetMonth)
  const monthNum = mIdx >= 0 ? String(mIdx + 1).padStart(2, '0') : '01'
  const yearNum = Number(targetYear) || new Date().getFullYear()
  return `${yearNum}-${monthNum}-01`
}

/**
 * Normalizes Excel serial dates, ISO dates, DD/MM/YYYY, or defaults to target month's 1st day
 */
export function normalizeDate(rawDate, targetMonth, targetYear) {
  const fallback = buildDefaultMonthDate(targetMonth, targetYear)
  if (rawDate === null || rawDate === undefined || rawDate === '') return fallback

  // Excel serial number (days since 1899-12-30)
  if (typeof rawDate === 'number' && rawDate > 25000 && rawDate < 90000) {
    const utcDays = Math.floor(rawDate - 25569)
    const d = new Date(utcDays * 86400 * 1000)
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear()
      const m = String(d.getUTCMonth() + 1).padStart(2, '0')
      const day = String(d.getUTCDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }
  }

  const s = normalizeDigits(String(rawDate)).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/)
  if (dmy) {
    const day = dmy[1].padStart(2, '0')
    const month = dmy[2].padStart(2, '0')
    let year = dmy[3]
    if (year.length === 2) year = `20${year}`
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`
    }
  }

  const parsed = new Date(s)
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear()
    const m = String(parsed.getMonth() + 1).padStart(2, '0')
    const day = String(parsed.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  return fallback
}

/**
 * Detects whether a row label represents a financial summary line rather than a line item
 */
export function detectSummaryKey(label) {
  const s = String(label || '').trim()
  if (!s) return null
  for (const entry of SUMMARY_KEYWORDS) {
    if (entry.patterns.some((re) => re.test(s))) {
      return entry.key
    }
  }
  return null
}

function matchAliasScore(cellText, field) {
  const norm = String(cellText || '').toLowerCase().replace(/[:*]/g, '').trim()
  if (!norm) return 0
  const aliases = COLUMN_ALIASES[field] || []
  for (const alias of aliases) {
    if (norm === alias) return 10
    if (norm.includes(alias) && alias.length >= 3) return 6
  }
  return 0
}

/**
 * Dynamically loads SheetJS (`xlsx`) and parses the workbook buffer
 */
export async function loadWorkbook(file) {
  const XLSX = await import('xlsx')
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false })
  return {
    XLSX,
    workbook,
    sheetNames: workbook.SheetNames || [],
  }
}

/**
 * Inspects a worksheet: extracts 2D rows, detects header row, and auto-maps columns
 */
export function inspectWorksheet(XLSX, workbook, sheetName) {
  const ws = workbook.Sheets[sheetName]
  if (!ws) {
    return {
      rows: [],
      headers: [],
      headerRowIndex: 0,
      columnMap: { name: -1, amount: -1, category: -1, date: -1, note: -1 },
      confidence: 'low',
      needsManualMapping: true,
    }
  }

  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
  if (!rows.length) {
    return {
      rows: [],
      headers: [],
      headerRowIndex: 0,
      columnMap: { name: -1, amount: -1, category: -1, date: -1, note: -1 },
      confidence: 'low',
      needsManualMapping: true,
    }
  }

  // Scan top 20 rows to find the most likely header row
  let bestRowIdx = 0
  let bestScore = 0
  let bestMap = { name: -1, amount: -1, category: -1, date: -1, note: -1 }

  const scanLimit = Math.min(20, rows.length)
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r] || []
    const usedCols = new Set()
    const candidateMap = { name: -1, amount: -1, category: -1, date: -1, note: -1 }
    let rowScore = 0

    for (const field of ['name', 'amount', 'category', 'date', 'note']) {
      let colBest = -1
      let colBestScore = 0
      for (let c = 0; c < row.length; c++) {
        if (usedCols.has(c)) continue
        const s = matchAliasScore(row[c], field)
        if (s > colBestScore) {
          colBestScore = s
          colBest = c
        }
      }
      if (colBest >= 0 && colBestScore >= 6) {
        candidateMap[field] = colBest
        usedCols.add(colBest)
        rowScore += colBestScore
      }
    }

    if (rowScore > bestScore) {
      bestScore = rowScore
      bestRowIdx = r
      bestMap = candidateMap
    }
  }

  const headers = (rows[bestRowIdx] || []).map((cell, idx) => {
    const label = String(cell || '').trim()
    return label || `Column ${idx + 1}`
  })

  const hasRequired = bestMap.name >= 0 && bestMap.amount >= 0
  const confidence = hasRequired ? (bestScore >= 20 ? 'high' : 'medium') : 'low'

  // Fallback column guesses if auto-detect couldn't find required fields
  if (bestMap.name < 0 && headers.length > 0) bestMap.name = 0
  if (bestMap.amount < 0 && headers.length > 1) bestMap.amount = 1

  return {
    rows,
    headers,
    headerRowIndex: bestRowIdx,
    columnMap: bestMap,
    confidence,
    needsManualMapping: !hasRequired,
  }
}

/**
 * Extracts normalized expense items + detected summary totals from sheet 2D rows
 */
export function extractItemsFromSheetRows({
  rows,
  headerRowIndex = 0,
  columnMap,
  targetMonth,
  targetYear,
}) {
  const items = []
  const summary = {
    openingBalance: null,
    monthlyCollection: null,
    statedTotalExpense: null,
    closingBalance: null,
    netCashFlow: null,
    saving: null,
  }

  if (!Array.isArray(rows) || rows.length <= headerRowIndex + 1) {
    return { items, summary }
  }

  const nameCol = Number(columnMap?.name ?? -1)
  const amountCol = Number(columnMap?.amount ?? -1)
  const catCol = Number(columnMap?.category ?? -1)
  const dateCol = Number(columnMap?.date ?? -1)
  const noteCol = Number(columnMap?.note ?? -1)

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r]
    if (!Array.isArray(row)) continue

    const rawName = nameCol >= 0 ? row[nameCol] : ''
    const rawAmount = amountCol >= 0 ? row[amountCol] : ''
    const rawCat = catCol >= 0 ? row[catCol] : ''
    const rawDate = dateCol >= 0 ? row[dateCol] : ''
    const rawNote = noteCol >= 0 ? row[noteCol] : ''

    const trimmedName = String(rawName ?? '').trim()
    const amountVal = parseAmount(rawAmount)

    // Skip blank rows
    if (!trimmedName && amountVal === null) continue

    // Check summary rows across the label or full row text
    const summaryKey = detectSummaryKey(trimmedName) || detectSummaryKey(rawCat)
    if (summaryKey) {
      if (amountVal !== null && Number.isFinite(amountVal)) {
        if (summary[summaryKey] === null || summaryKey === 'statedTotalExpense') {
          summary[summaryKey] = Math.abs(amountVal)
        }
      }
      continue
    }

    // Skip repeated header labels or pure divider strings
    if (matchAliasScore(trimmedName, 'name') === 10 && amountVal === null) continue
    if (/^[-=_*.\s]+$/.test(trimmedName)) continue

    const warnings = []
    const cleanedOriginal = String(rawName || '').trim()
    const sanitizedName = sanitizeText(sanitizeExpenseName(cleanedOriginal), 100)

    if (cleanedOriginal.length > 100) {
      warnings.push('Name truncated to 100 characters for Firestore rules')
    }
    if (!sanitizedName) {
      warnings.push('Missing item name')
    }
    if (amountVal === null || !Number.isFinite(amountVal) || amountVal <= 0) {
      warnings.push(amountVal === null ? 'Invalid or missing amount' : 'Amount must be greater than 0')
    }

    items.push({
      id: `stg_${Date.now()}_${r}_${Math.random().toString(36).slice(2, 6)}`,
      sourceRow: r + 1,
      name: sanitizedName || 'Unnamed Expense',
      amount: amountVal !== null && Number.isFinite(amountVal) ? amountVal : 0,
      category: normalizeCategory(rawCat, sanitizedName),
      date: normalizeDate(rawDate, targetMonth, targetYear),
      description: sanitizeText(rawNote, 240),
      confidence: warnings.length > 0 ? 'low' : 'high',
      warnings,
    })
  }

  return { items, summary }
}

/**
 * Runtime AI Vision configuration (priority: sessionStorage -> localStorage -> env var)
 * Raw .env.local keys are never printed into form inputs.
 */
export function getRuntimeVisionConfig() {
  let sessionKey = ''
  let sessionModel = ''
  let deviceKey = ''
  let deviceModel = ''
  try {
    sessionKey = sessionStorage.getItem(SESSION_KEY_API) || ''
    sessionModel = sessionStorage.getItem(SESSION_KEY_MODEL) || ''
    if (sessionModel && DEPRECATED_GEMINI_MODELS.has(sessionModel.trim().replace(/^models\//i, '').toLowerCase())) {
      sessionModel = DEFAULT_GEMINI_MODEL
      sessionStorage.setItem(SESSION_KEY_MODEL, DEFAULT_GEMINI_MODEL)
    }
  } catch {
    // sessionStorage unavailable
  }
  try {
    deviceKey = localStorage.getItem(LOCAL_KEY_API) || ''
    deviceModel = localStorage.getItem(LOCAL_KEY_MODEL) || ''
    if (deviceModel && DEPRECATED_GEMINI_MODELS.has(deviceModel.trim().replace(/^models\//i, '').toLowerCase())) {
      deviceModel = DEFAULT_GEMINI_MODEL
      localStorage.setItem(LOCAL_KEY_MODEL, DEFAULT_GEMINI_MODEL)
    }
  } catch {
    // localStorage unavailable
  }
  const envKey = import.meta.env.VITE_GEMINI_API_KEY || ''
  const envModel = import.meta.env.VITE_GEMINI_MODEL || ''

  const apiKey = (sessionKey || deviceKey || envKey || '').trim()
  const model = normalizeGeminiModel(sessionModel || deviceModel || envModel || DEFAULT_GEMINI_MODEL)
  const source = sessionKey ? 'session' : deviceKey ? 'device' : envKey ? 'env' : 'none'

  return {
    apiKey,
    model,
    source,
  }
}

export function saveRuntimeVisionConfig({ apiKey, model, rememberOnDevice = false }) {
  const cleanKey = (apiKey || '').trim()
  const cleanModel = normalizeGeminiModel(model)

  try {
    if (rememberOnDevice) {
      if (cleanKey) {
        localStorage.setItem(LOCAL_KEY_API, cleanKey)
      } else {
        localStorage.removeItem(LOCAL_KEY_API)
      }
      localStorage.setItem(LOCAL_KEY_MODEL, cleanModel)
      sessionStorage.removeItem(SESSION_KEY_API)
      sessionStorage.removeItem(SESSION_KEY_MODEL)
    } else {
      if (cleanKey) {
        sessionStorage.setItem(SESSION_KEY_API, cleanKey)
      } else {
        sessionStorage.removeItem(SESSION_KEY_API)
      }
      sessionStorage.setItem(SESSION_KEY_MODEL, cleanModel)
      localStorage.removeItem(LOCAL_KEY_API)
      localStorage.removeItem(LOCAL_KEY_MODEL)
    }
  } catch {
    // ignore storage errors
  }
}

export function clearRuntimeVisionConfig() {
  try {
    sessionStorage.removeItem(SESSION_KEY_API)
    sessionStorage.removeItem(SESSION_KEY_MODEL)
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(LOCAL_KEY_API)
    localStorage.removeItem(LOCAL_KEY_MODEL)
  } catch {
    // ignore
  }
}

/**
 * Sends a lightweight ping to Gemini generateContent to verify API key & model availability
 */
export async function testGeminiApiKey({ apiKey, model = DEFAULT_GEMINI_MODEL }) {
  const cleanKey = (apiKey || '').trim()
  const cleanModel = normalizeGeminiModel(model)
  if (!cleanKey) {
    return { ok: false, error: 'Enter a Gemini API key first (or keep VITE_GEMINI_API_KEY in .env.local).' }
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Reply with OK' }] }],
        generationConfig: { maxOutputTokens: 4, temperature: 0 },
      }),
    })

    if (!response.ok) {
      const errJson = await response.json().catch(() => null)
      const apiMsg = errJson?.error?.message || ''
      if (response.status === 400 || response.status === 403) {
        return { ok: false, error: apiMsg || `Invalid API key or permission denied (HTTP ${response.status}).` }
      }
      if (response.status === 404) {
        return { ok: false, error: apiMsg || `Model "${cleanModel}" not found (HTTP 404).` }
      }
      if (response.status === 429) {
        return { ok: false, error: apiMsg || 'Quota exceeded (HTTP 429). Try again later or check billing/limits.' }
      }
      return { ok: false, error: apiMsg || `API error (HTTP ${response.status}).` }
    }

    const json = await response.json().catch(() => ({}))
    const reply = (json?.candidates?.[0]?.content?.parts?.[0]?.text || 'OK').trim()
    return { ok: true, model: cleanModel, reply }
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error while testing Gemini API key.' }
  }
}

/**
 * Helper: convert Blob/File to Base64 data URL (images compressed via receiptService)
 */
export async function preparePreviewDataUrl(file) {
  if (!file) return null
  if (file.type === SUPPORTED_PDF_TYPE || (file.name || '').toLowerCase().endsWith('.pdf')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
  }
  // Reuse compressImageToBase64 from receiptService.js for crisp OCR/Vision previews
  return compressImageToBase64(file, 1400, 0.8)
}

/**
 * Primary Extractor: Gemini REST Structured Vision Extraction (for images & PDFs)
 */
export async function parseWithGeminiVision({
  file,
  base64DataUrl,
  targetMonth,
  targetYear,
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
}) {
  if (!apiKey) {
    throw new Error('No Gemini API key configured.')
  }

  const dataUrl = base64DataUrl || (await preparePreviewDataUrl(file))
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/)
  if (!match) {
    throw new Error('Could not encode file as Base64 for AI Vision.')
  }
  const mimeType = match[1]
  const base64Body = match[2]

  const prompt = [
    'Extract every expense line item and any monthly summary totals from this community expense sheet (may be English, Urdu, bilingual, printed table, Excel screenshot, or handwritten slip).',
    `Default billing period context: ${targetMonth} ${targetYear}.`,
    'Rules:',
    '- Return strictly valid JSON with this schema:',
    '  {',
    '    "detectedMonth": "string or null (e.g. October)",',
    '    "detectedYear": "number or null",',
    '    "currency": "PKR",',
    '    "items": [{ "name": "string", "amount": number, "category": "Security|Maintenance|Utilities|Miscellaneous|Capital", "date": "YYYY-MM-DD or null", "note": "string", "confidence": "high|medium|low" }],',
    '    "summary": { "openingBalance": number|null, "monthlyCollection": number|null, "statedTotalExpense": number|null, "closingBalance": number|null }',
    '  }',
    '- Do NOT include Total, Grand Total, Subtotal, Opening Balance, Monthly Collection, or Closing Balance rows inside items[]. Put them inside summary{}.',
    '- Parse Pakistani currency amounts cleanly as plain numbers (no commas or Rs.).',
    '- Translate or keep item names concise (max 100 chars).',
  ].join('\n')

  const cleanModel = normalizeGeminiModel(model)
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: base64Body,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  })

  if (!response.ok) {
    const errText = await response.text().catch(() => '')
    throw new Error(`AI Vision request failed (HTTP ${response.status})${errText ? ': ' + errText.slice(0, 180) : ''}`)
  }

  const json = await response.json()
  const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  if (!rawContent) {
    throw new Error('AI Vision returned an empty response.')
  }

  const cleanedJsonText = rawContent.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim()
  const parsed = JSON.parse(cleanedJsonText)

  const rawItems = Array.isArray(parsed.items) ? parsed.items : []
  const items = rawItems.map((it, idx) => {
    const warnings = []
    const cleanedOriginal = String(it.name || '').trim()
    const sanitizedName = sanitizeText(sanitizeExpenseName(cleanedOriginal), 100)
    const amountVal = parseAmount(it.amount)

    if (cleanedOriginal.length > 100) warnings.push('Name truncated to 100 characters for Firestore rules')
    if (!sanitizedName) warnings.push('Missing item name')
    if (amountVal === null || !Number.isFinite(amountVal) || amountVal <= 0) {
      warnings.push('Invalid or non-positive amount')
    }

    const conf = ['high', 'medium', 'low'].includes(it.confidence) ? it.confidence : 'medium'
    if (conf === 'low') warnings.push('Low AI confidence — verify against preview')

    return {
      id: `vis_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      sourceRow: idx + 1,
      name: sanitizedName || 'Unnamed Expense',
      amount: amountVal !== null && Number.isFinite(amountVal) ? amountVal : 0,
      category: normalizeCategory(it.category, sanitizedName),
      date: normalizeDate(it.date, targetMonth, targetYear),
      description: sanitizeText(it.note || '', 240),
      confidence: warnings.length > 0 && conf === 'high' ? 'medium' : conf,
      warnings,
    }
  }).filter((it) => {
    const sk = detectSummaryKey(it.name)
    return !sk
  })

  const s = parsed.summary || {}
  return {
    parser: 'ai_vision',
    model,
    detectedMonth: parsed.detectedMonth || null,
    detectedYear: parsed.detectedYear ? Number(parsed.detectedYear) : null,
    currency: parsed.currency || 'PKR',
    items,
    summary: {
      openingBalance: parseAmount(s.openingBalance),
      monthlyCollection: parseAmount(s.monthlyCollection),
      statedTotalExpense: parseAmount(s.statedTotalExpense),
      closingBalance: parseAmount(s.closingBalance),
      netCashFlow: null,
      saving: null,
    },
    rawText: '',
  }
}

/**
 * Fallback Extractor: Zero-Key Offline OCR via dynamically imported `tesseract.js`
 */
export async function parseWithOfflineOCR({
  file,
  base64DataUrl,
  targetMonth,
  targetYear,
  onProgress,
}) {
  if (onProgress) onProgress({ stage: 'Loading OCR engine...', pct: 10 })
  const Tesseract = await import('tesseract.js')
  const recognizeFn = Tesseract.recognize || Tesseract.default?.recognize
  if (typeof recognizeFn !== 'function') {
    throw new Error('Could not initialize Tesseract OCR engine.')
  }

  const source = base64DataUrl || (await preparePreviewDataUrl(file))
  const result = await recognizeFn(source, 'eng', {
    logger: (m) => {
      if (onProgress && m?.status) {
        const pct = typeof m.progress === 'number' ? Math.round(15 + m.progress * 75) : 50
        onProgress({ stage: `OCR: ${m.status}`, pct })
      }
    },
  })

  const rawText = result?.data?.text || ''
  if (onProgress) onProgress({ stage: 'Extracting rows...', pct: 94 })

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3)

  const items = []
  const summary = {
    openingBalance: null,
    monthlyCollection: null,
    statedTotalExpense: null,
    closingBalance: null,
    netCashFlow: null,
    saving: null,
  }

  // 1) Clean end-of-line match: "Security Expense   205,914" or "Bulb Rs. 1,200/-"
  const rowRegexEnd = /^(.*?)\s+(?:Rs\.?|PKR)?\s*(-?[\d,]+(?:\.\d{1,2})?)\s*(?:\/-)?\s*$/i
  // 2) Multi-column / sidebar-layout match: "Security Expense  205,914  For any questions..."
  const rowRegexInline = /^([A-Za-z][A-Za-z0-9\s&().,'/-]{1,52}?)\s+(?:Rs\.?|PKR)?\s*(-?(?:\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{3,6}))\b/i
  const noiseLineRegex = /^(date|item|description|amount|particulars|sr\.?\s*no|notes|point\s+of\s+contact|scope\s+of|nature\s+of|formulae|monthly\s+expense\s+sheet|for\s+any\s+questions|this\s+document|the\s+management|indicator|therefore|overview|collections\s+and)/i
  const monthPrefixRegex = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\s*[,\s-]*\d{0,2}\s*[,\s-]*$/i

  lines.forEach((line, idx) => {
    const cleanedLine = normalizeDigits(line).replace(/[|[\]{}«»_=]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (!cleanedLine || noiseLineRegex.test(cleanedLine)) return

    let match = cleanedLine.match(rowRegexEnd)
    let usedInlineFallback = false
    if (!match) {
      match = cleanedLine.match(rowRegexInline)
      usedInlineFallback = Boolean(match)
    }
    if (!match) return

    let desc = match[1].replace(/^[\d.)\-\s:•*]+/, '').replace(/[:\-–—\s]+$/, '').trim()
    const rawNumStr = match[2]
    if (!desc || desc.length < 2) return
    if (noiseLineRegex.test(desc)) return
    // Ignore year numbers attached to month titles (e.g. "October 2026" or "December 01, 2025")
    if (monthPrefixRegex.test(desc) && /^20\d{2}$/.test(rawNumStr.replace(/,/g, ''))) return
    // Ignore phone numbers (e.g. 0301-3377675)
    if (/^03\d{2}/.test(rawNumStr.replace(/[^\d]/g, ''))) return
    // Ignore single-word numeric/formula fragments on inline fallback
    if (usedInlineFallback && /\b(shb|contact|rizwan|effective|therefore|deficit|saving)\b/i.test(desc) && !detectSummaryKey(desc)) {
      return
    }

    const amountVal = parseAmount(rawNumStr)
    if (amountVal === null || !Number.isFinite(amountVal) || amountVal === 0) return

    const summaryKey = detectSummaryKey(desc)
    if (summaryKey) {
      summary[summaryKey] = Math.abs(amountVal)
      return
    }

    if (amountVal <= 0) return

    const sanitizedName = sanitizeText(sanitizeExpenseName(desc), 100)
    const warnings = [
      usedInlineFallback
        ? 'Extracted from multi-column OCR — please verify name & amount'
        : 'Extracted by offline OCR — please verify name & amount',
    ]
    if (desc.length > 100) warnings.push('Name truncated to 100 characters for Firestore rules')

    items.push({
      id: `ocr_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      sourceRow: idx + 1,
      name: sanitizedName || 'OCR Item',
      amount: amountVal,
      category: normalizeCategory('', sanitizedName),
      date: buildDefaultMonthDate(targetMonth, targetYear),
      description: '',
      confidence: usedInlineFallback ? 'low' : (amountVal >= 100 ? 'medium' : 'low'),
      warnings,
    })
  })

  if (onProgress) onProgress({ stage: 'Done', pct: 100 })

  return {
    parser: 'offline_ocr',
    detectedMonth: null,
    detectedYear: null,
    currency: 'PKR',
    items,
    summary,
    rawText,
  }
}

/**
 * Unified Image / PDF Parser: tries Gemini Vision first if key present, falls back to Offline OCR
 */
export async function parseMediaExpenseSheet({
  file,
  base64DataUrl,
  targetMonth,
  targetYear,
  apiKey,
  model,
  preferOCR = false,
  onProgress,
}) {
  const isPdf = file.type === SUPPORTED_PDF_TYPE || (file.name || '').toLowerCase().endsWith('.pdf')

  if (apiKey && !preferOCR) {
    try {
      if (onProgress) onProgress({ stage: `Analyzing with AI Vision (${model || DEFAULT_GEMINI_MODEL})...`, pct: 35 })
      const res = await parseWithGeminiVision({
        file,
        base64DataUrl,
        targetMonth,
        targetYear,
        apiKey,
        model: model || DEFAULT_GEMINI_MODEL,
      })
      if (onProgress) onProgress({ stage: 'Done', pct: 100 })
      return { ...res, fallbackReason: null }
    } catch (err) {
      if (isPdf) {
        throw new Error(`AI Vision failed for PDF: ${err.message}. For PDFs without AI Vision, export as Excel/CSV or upload a screenshot image (PNG/JPG).`)
      }
      if (onProgress) onProgress({ stage: 'AI Vision unavailable — switching to Offline OCR...', pct: 20 })
      const ocrRes = await parseWithOfflineOCR({ file, base64DataUrl, targetMonth, targetYear, onProgress })
      return { ...ocrRes, fallbackReason: err.message }
    }
  }

  if (isPdf) {
    throw new Error('PDF parsing requires an optional Gemini Vision API key in "AI Vision Settings". You can also convert the PDF page to PNG/JPG for offline OCR or use Excel/CSV.')
  }

  const ocrRes = await parseWithOfflineOCR({ file, base64DataUrl, targetMonth, targetYear, onProgress })
  return {
    ...ocrRes,
    fallbackReason: preferOCR ? null : 'No AI Vision key configured — used offline OCR.',
  }
}

/**
 * Downloads a clean sample Excel (.xlsx) template for committee members
 */
export async function downloadSampleTemplateXLSX() {
  const XLSX = await import('xlsx')
  const sampleRows = [
    ['Date', 'Category', 'Item Name', 'Amount', 'Note'],
    ['2026-10-01', 'Security', 'Security Expense', 205914, 'Guards monthly payroll'],
    ['2026-10-05', 'Security', 'Sweeper Salary', 30000, 'Monthly sweeping salary'],
    ['2026-10-10', 'Utilities', 'Electrical Accessories', 6300, 'Street lights & wiring'],
    ['2026-10-12', 'Maintenance', 'Painter Charges', 2000, 'Gate touchup'],
    ['', '', 'Opening Balance', 50400, 'Optional summary row'],
    ['', '', 'Monthly Collection', 291350, 'Optional summary row'],
    ['', '', 'Total', 244214, 'Optional cross-check row'],
  ]
  const ws = XLSX.utils.aoa_to_sheet(sampleRows)
  ws['!cols'] = [{ wch: 14 }, { wch: 15 }, { wch: 28 }, { wch: 14 }, { wch: 28 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Expense Sheet')
  XLSX.writeFile(wb, 'Sector_7D1_Expense_Sheet_Template.xlsx')
}
