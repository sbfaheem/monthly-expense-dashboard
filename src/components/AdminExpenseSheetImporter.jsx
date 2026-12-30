// src/components/AdminExpenseSheetImporter.jsx
// 4-step frosted-glass importer for Excel/CSV spreadsheets, images/screenshots, and PDFs.
// Lazy-loaded inside AdminPanel so zero parsing code ships in the public /view bundle.

import { useState, useEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import {
  X, Upload, FileSpreadsheet, Image as ImageIcon, FileText, Sparkles,
  CheckCircle2, AlertTriangle, Plus, Trash2, RotateCcw, Download,
  ChevronDown, ChevronUp, Settings2, ZoomIn, ZoomOut, RefreshCw,
  ShieldAlert, ArrowRight, ArrowLeft, Eye, EyeOff, ListChecks, Loader2, Check,
  ExternalLink, PlugZap
} from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import MonthCalendarPicker from './MonthCalendarPicker'
import {
  ADMIN_CATEGORIES,
  MONTHS,
  DEFAULT_GEMINI_MODEL,
  validateImportFile,
  loadWorkbook,
  inspectWorksheet,
  extractItemsFromSheetRows,
  preparePreviewDataUrl,
  parseMediaExpenseSheet,
  getRuntimeVisionConfig,
  saveRuntimeVisionConfig,
  clearRuntimeVisionConfig,
  testGeminiApiKey,
  downloadSampleTemplateXLSX,
  buildDefaultMonthDate,
  sanitizeText,
} from '../utils/expenseSheetParser'
import {
  computeImportDiff,
  commitImportBatch,
  rollbackLastImport,
  getRollbackSnapshot,
  downloadJSONFile,
} from '../utils/expenseImportEngine'

const fmtPKR = (n) => `PKR ${Math.round(Number(n || 0)).toLocaleString('en-PK')}`

export default function AdminExpenseSheetImporter({
  isOpen,
  onClose,
  selectedMonth,
  selectedYear,
  existingExpenses = [],
  existingRecords = [],
  onCommitSuccess,
}) {
  const { lang } = useLanguage()
  const isUrdu = lang === 'ur'

  const [step, setStep] = useState(1) // 1: Upload, 2: Parsing/Mapping, 3: Preview/Diff, 4: Result
  const [targetMonth, setTargetMonth] = useState(selectedMonth || 'October')
  const [targetYear, setTargetYear] = useState(selectedYear || new Date().getFullYear())
  const [dragActive, setDragActive] = useState(false)

  // File & preview state
  const [file, setFile] = useState(null)
  const [fileKind, setFileKind] = useState(null) // 'spreadsheet' | 'image' | 'pdf'
  const [previewUrl, setPreviewUrl] = useState(null)
  const [previewZoom, setPreviewZoom] = useState(1)
  const [mobilePane, setMobilePane] = useState('items') // 'items' | 'preview'

  // AI Vision runtime config (sessionStorage default, optional localStorage on private admin PC)
  const [showVisionSettings, setShowVisionSettings] = useState(false)
  const [visionKeyInput, setVisionKeyInput] = useState('')
  const [visionModelInput, setVisionModelInput] = useState(DEFAULT_GEMINI_MODEL)
  const [visionSource, setVisionSource] = useState('none')
  const [preferOCR, setPreferOCR] = useState(false)
  const [showVisionKey, setShowVisionKey] = useState(false)
  const [rememberOnDevice, setRememberOnDevice] = useState(false)
  const [testingKey, setTestingKey] = useState(false)
  const [keyTestResult, setKeyTestResult] = useState(null)

  // Spreadsheet workbook & manual column mapping state
  const [workbookState, setWorkbookState] = useState(null) // { XLSX, workbook, sheetNames }
  const [activeSheetName, setActiveSheetName] = useState('')
  const [sheetInspect, setSheetInspect] = useState(null) // { rows, headers, headerRowIndex, columnMap, confidence, needsManualMapping }
  const [showColumnMapper, setShowColumnMapper] = useState(false)

  // Parsing status
  const [parsing, setParsing] = useState(false)
  const [parseProgress, setParseProgress] = useState({ stage: '', pct: 0 })
  const [parserUsed, setParserUsed] = useState('')
  const [fallbackNotice, setFallbackNotice] = useState('')
  const [ocrRawText, setOcrRawText] = useState('')
  const [showRawOcr, setShowRawOcr] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Staged items, summary detection & import mode
  const [stagedItems, setStagedItems] = useState([])
  const [detectedSummary, setDetectedSummary] = useState({
    openingBalance: null,
    monthlyCollection: null,
    statedTotalExpense: null,
    closingBalance: null,
  })
  const [importMode, setImportMode] = useState('merge') // 'merge' | 'replace'
  const [replaceConfirmed, setReplaceConfirmed] = useState(false)
  const [syncOpening, setSyncOpening] = useState(false)
  const [syncCollection, setSyncCollection] = useState(false)

  // Commit & rollback state
  const [committing, setCommitting] = useState(false)
  const [commitProgress, setCommitProgress] = useState(0)
  const [commitResult, setCommitResult] = useState(null)
  const [rollbackSnap, setRollbackSnap] = useState(null)
  const [rollingBack, setRollingBack] = useState(false)

  const fileInputRef = useRef(null)
  const stepContainerRef = useRef(null)

  const targetMonthKey = `${targetMonth} ${targetYear}`

  const existingRecord = useMemo(
    () => (existingRecords || []).find((r) => r.month === targetMonthKey) || null,
    [existingRecords, targetMonthKey]
  )

  // Initialize runtime config & rollback state when modal opens
  useEffect(() => {
    if (!isOpen) return
    setTargetMonth(selectedMonth || MONTHS[new Date().getMonth()])
    setTargetYear(selectedYear || new Date().getFullYear())
    const cfg = getRuntimeVisionConfig()
    setVisionKeyInput(cfg.source === 'session' || cfg.source === 'device' ? cfg.apiKey : '')
    setVisionModelInput(cfg.model || DEFAULT_GEMINI_MODEL)
    setVisionSource(cfg.source)
    setRememberOnDevice(cfg.source === 'device')
    setShowVisionKey(false)
    setKeyTestResult(null)
    setRollbackSnap(getRollbackSnapshot())
    setErrorMsg('')
  }, [isOpen, selectedMonth, selectedYear])

  // Smooth GSAP step reveal (respects prefers-reduced-motion)
  useEffect(() => {
    if (!isOpen || !stepContainerRef.current) return
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) return
    gsap.fromTo(
      stepContainerRef.current,
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 0.28, ease: 'power2.out' }
    )
  }, [isOpen, step])

  // Compute live reconciliation diff & stats
  const { rows: diffRows, stats } = useMemo(
    () =>
      computeImportDiff({
        stagedItems,
        existingExpenses,
        targetMonthKey,
        importMode,
      }),
    [stagedItems, existingExpenses, targetMonthKey, importMode]
  )

  // Math cross-check against stated total (if detected)
  const statedTotal = detectedSummary?.statedTotalExpense
  const hasStatedTotal = Number.isFinite(Number(statedTotal)) && Number(statedTotal) > 0
  const statedDelta = hasStatedTotal ? stats.includedSum - Number(statedTotal) : 0
  const hasMathDiscrepancy = hasStatedTotal && Math.abs(statedDelta) > 0.5

  if (!isOpen) return null

  const resetImporter = () => {
    setStep(1)
    setFile(null)
    setFileKind(null)
    setPreviewUrl(null)
    setPreviewZoom(1)
    setWorkbookState(null)
    setActiveSheetName('')
    setSheetInspect(null)
    setShowColumnMapper(false)
    setStagedItems([])
    setDetectedSummary({ openingBalance: null, monthlyCollection: null, statedTotalExpense: null, closingBalance: null })
    setImportMode('merge')
    setReplaceConfirmed(false)
    setSyncOpening(false)
    setSyncCollection(false)
    setParserUsed('')
    setFallbackNotice('')
    setOcrRawText('')
    setShowRawOcr(false)
    setErrorMsg('')
    setCommitResult(null)
  }

  const handleSaveVisionConfig = () => {
    saveRuntimeVisionConfig({
      apiKey: visionKeyInput,
      model: visionModelInput,
      rememberOnDevice,
    })
    const updated = getRuntimeVisionConfig()
    setVisionSource(updated.source)
    setShowVisionSettings(false)
  }

  const handleClearVisionConfig = () => {
    clearRuntimeVisionConfig()
    setVisionKeyInput('')
    setVisionModelInput(DEFAULT_GEMINI_MODEL)
    setRememberOnDevice(false)
    setKeyTestResult(null)
    const updated = getRuntimeVisionConfig()
    setVisionSource(updated.source)
  }

  const handleTestVisionKey = async () => {
    setTestingKey(true)
    setKeyTestResult(null)
    try {
      const cfg = getRuntimeVisionConfig()
      const keyToTest = visionKeyInput.trim() || cfg.apiKey
      const modelToTest = visionModelInput.trim() || cfg.model || DEFAULT_GEMINI_MODEL
      const res = await testGeminiApiKey({ apiKey: keyToTest, model: modelToTest })
      if (res.ok) {
        setKeyTestResult({ ok: true, message: `Connected to ${res.model}` })
      } else {
        setKeyTestResult({ ok: false, message: res.error })
      }
    } finally {
      setTestingKey(false)
    }
  }

  const applySheetExtraction = (inspectObj, m = targetMonth, y = targetYear) => {
    const { items, summary } = extractItemsFromSheetRows({
      rows: inspectObj.rows,
      headerRowIndex: inspectObj.headerRowIndex,
      columnMap: inspectObj.columnMap,
      targetMonth: m,
      targetYear: y,
    })
    setStagedItems(items)
    setDetectedSummary(summary)
    setSyncOpening(summary.openingBalance !== null)
    setSyncCollection(summary.monthlyCollection !== null)
    setParserUsed('SheetJS (Local Excel/CSV)')
  }

  const handleFileSelected = async (selectedFile) => {
    setErrorMsg('')
    setFallbackNotice('')
    const validation = validateImportFile(selectedFile)
    if (!validation.ok) {
      setErrorMsg(validation.error)
      return
    }

    setFile(selectedFile)
    setFileKind(validation.kind)
    setStep(2)
    setParsing(true)
    setParseProgress({ stage: 'Preparing file...', pct: 10 })

    try {
      if (validation.kind === 'spreadsheet') {
        setParseProgress({ stage: 'Loading SheetJS parser...', pct: 30 })
        const wbObj = await loadWorkbook(selectedFile)
        setWorkbookState(wbObj)
        const firstSheet = wbObj.sheetNames[0] || ''
        setActiveSheetName(firstSheet)
        setParseProgress({ stage: 'Detecting headers & columns...', pct: 70 })
        const inspectObj = inspectWorksheet(wbObj.XLSX, wbObj.workbook, firstSheet)
        setSheetInspect(inspectObj)
        setShowColumnMapper(inspectObj.needsManualMapping || wbObj.sheetNames.length > 1)
        applySheetExtraction(inspectObj, targetMonth, targetYear)
        setParseProgress({ stage: 'Done', pct: 100 })
        if (!inspectObj.needsManualMapping && wbObj.sheetNames.length === 1) {
          setStep(3)
        }
      } else {
        // Image or PDF
        setParseProgress({ stage: 'Compressing preview...', pct: 15 })
        const dataUrl = await preparePreviewDataUrl(selectedFile)
        setPreviewUrl(dataUrl)
        const cfg = getRuntimeVisionConfig()
        const activeKey = visionKeyInput.trim() || cfg.apiKey
        const activeModel = visionModelInput.trim() || cfg.model || DEFAULT_GEMINI_MODEL

        const result = await parseMediaExpenseSheet({
          file: selectedFile,
          base64DataUrl: dataUrl,
          targetMonth,
          targetYear,
          apiKey: activeKey,
          model: activeModel,
          preferOCR,
          onProgress: (p) => setParseProgress(p),
        })

        setStagedItems(result.items || [])
        setDetectedSummary(result.summary || { openingBalance: null, monthlyCollection: null, statedTotalExpense: null, closingBalance: null })
        setSyncOpening(result.summary?.openingBalance !== null)
        setSyncCollection(result.summary?.monthlyCollection !== null)
        setParserUsed(result.parser === 'ai_vision' ? `AI Vision (${result.model || activeModel})` : 'Offline OCR (tesseract.js)')
        setOcrRawText(result.rawText || '')
        setShowRawOcr((result.items || []).length === 0 && Boolean(result.rawText))
        if (result.fallbackReason) {
          setFallbackNotice(result.fallbackReason)
        }
        setStep(3)
      }
    } catch (err) {
      console.error('Expense sheet parse error:', err)
      setErrorMsg(err?.message || 'Could not parse uploaded file.')
      setStep(1)
    } finally {
      setParsing(false)
    }
  }

  const handleSheetChange = (nextSheet) => {
    if (!workbookState) return
    setActiveSheetName(nextSheet)
    const inspectObj = inspectWorksheet(workbookState.XLSX, workbookState.workbook, nextSheet)
    setSheetInspect(inspectObj)
    applySheetExtraction(inspectObj, targetMonth, targetYear)
  }

  const handleColumnMapChange = (field, colIdx) => {
    if (!sheetInspect) return
    const nextMap = { ...sheetInspect.columnMap, [field]: Number(colIdx) }
    const nextInspect = { ...sheetInspect, columnMap: nextMap }
    setSheetInspect(nextInspect)
    applySheetExtraction(nextInspect, targetMonth, targetYear)
  }

  const handleHeaderRowChange = (rowIdx) => {
    if (!sheetInspect) return
    const r = Math.max(0, Math.min(sheetInspect.rows.length - 1, Number(rowIdx)))
    const headers = (sheetInspect.rows[r] || []).map((cell, idx) => String(cell || '').trim() || `Column ${idx + 1}`)
    const nextInspect = { ...sheetInspect, headerRowIndex: r, headers }
    setSheetInspect(nextInspect)
    applySheetExtraction(nextInspect, targetMonth, targetYear)
  }

  const updateRowField = (id, field, value) => {
    setStagedItems((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row
        const updated = { ...row, [field]: value }
        if (field === 'name') {
          updated.name = sanitizeText(value, 100)
          if (updated.confidence === 'low' && updated.name && Number(updated.amount) > 0) {
            updated.confidence = 'medium'
          }
        }
        if (field === 'amount') {
          const num = Number(value)
          updated.amount = value === '' ? '' : num
          if (Number.isFinite(num) && num > 0 && updated.name) {
            updated.warnings = (updated.warnings || []).filter((w) => !w.toLowerCase().includes('amount'))
          }
        }
        return updated
      })
    )
  }

  const handleAddBlankRow = () => {
    setStagedItems((prev) => [
      ...prev,
      {
        id: `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sourceRow: prev.length + 1,
        name: '',
        amount: '',
        category: 'Miscellaneous',
        date: buildDefaultMonthDate(targetMonth, targetYear),
        description: '',
        confidence: 'high',
        warnings: [],
        included: true,
      },
    ])
  }

  const handleRemoveRow = (id) => {
    setStagedItems((prev) => prev.filter((r) => r.id !== id))
  }

  const handleToggleAll = (checked) => {
    setStagedItems((prev) => prev.map((r) => ({ ...r, included: checked })))
  }

  const handleCommit = async () => {
    setErrorMsg('')
    if (importMode === 'replace' && !replaceConfirmed) {
      setErrorMsg(isUrdu ? 'براہِ کرم مکمل تبدیلی کی تصدیق کریں۔' : 'Please confirm the destructive Replace Entire Month checkbox.')
      return
    }
    if (stats.includedCount === 0 && !syncOpening && !syncCollection) {
      setErrorMsg(isUrdu ? 'کوئی درست آئٹم منتخب نہیں ہے۔' : 'No valid items selected to import.')
      return
    }

    setCommitting(true)
    setCommitProgress(10)
    try {
      const result = await commitImportBatch({
        monthKey: targetMonthKey,
        stagedRows: diffRows,
        existingExpenses,
        existingRecord,
        importMode,
        summarySync: {
          syncOpening,
          openingBalance: detectedSummary.openingBalance,
          syncCollection,
          monthlyCollection: detectedSummary.monthlyCollection,
        },
        filename: file?.name || 'manual-import',
        fileKind: fileKind || 'unknown',
        onProgress: (p) => setCommitProgress(p),
      })

      setCommitResult(result)
      setRollbackSnap(result.rollbackSnapshot)
      setStep(4)
      if (onCommitSuccess) {
        await onCommitSuccess(result, targetMonth, targetYear)
      }
    } catch (err) {
      console.error('Import commit failed:', err)
      setErrorMsg(err?.message || 'Failed to save imported records to Firestore.')
    } finally {
      setCommitting(false)
    }
  }

  const handleRollback = async () => {
    if (!rollbackSnap) return
    setRollingBack(true)
    setErrorMsg('')
    try {
      const res = await rollbackLastImport(rollbackSnap)
      setRollbackSnap(null)
      setCommitResult(null)
      if (onCommitSuccess) {
        await onCommitSuccess({ rolledBack: true, ...res }, targetMonth, targetYear)
      }
      resetImporter()
    } catch (err) {
      console.error('Rollback failed:', err)
      setErrorMsg(err?.message || 'Rollback failed. Download the backup JSON for manual recovery.')
    } finally {
      setRollingBack(false)
    }
  }

  const statusBadge = (status) => {
    if (status === 'NEW') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300/60 whitespace-nowrap">
          🟢 {isUrdu ? 'نیا' : 'NEW'}
        </span>
      )
    }
    if (status === 'UPDATE') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300/60 whitespace-nowrap">
          🟡 {isUrdu ? 'اپڈیٹ' : 'UPDATE'}
        </span>
      )
    }
    if (status === 'UNCHANGED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-300/60 whitespace-nowrap">
          ⚪ {isUrdu ? 'غیر تبدیل شدہ' : 'UNCHANGED'}
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-300/60 whitespace-nowrap">
        ⚠️ {isUrdu ? 'چیک کریں' : 'CHECK'}
      </span>
    )
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-md"
      dir={isUrdu ? 'rtl' : 'ltr'}
    >
      <div className="glass-panel w-full max-w-6xl max-h-[94vh] flex flex-col rounded-3xl overflow-hidden shadow-2xl border border-white/60 dark:border-white/15 bg-white/95 dark:bg-slate-900/95">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-emerald-600/10 via-transparent to-indigo-600/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-10 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center shadow-md shrink-0">
              <Upload size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                {isUrdu ? 'اخراجات کی شیٹ / تصویر اپلوڈ کریں' : 'Upload Expense Sheet / Image'}
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-semibold flex-wrap">
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary dark:text-emerald-300 font-bold" dir="ltr">
                  {targetMonthKey}
                </span>
                <span>•</span>
                <span>
                  {isUrdu ? `مرحلہ ${step} / 4` : `Step ${step} of 4`}
                </span>
                {parserUsed && (
                  <>
                    <span>•</span>
                    <span className="text-indigo-600 dark:text-indigo-300 font-bold" dir="ltr">
                      {parserUsed}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {rollbackSnap && (
              <button
                type="button"
                onClick={handleRollback}
                disabled={rollingBack || committing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-300/70 text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
                title={`Restore ${rollbackSnap.monthKey} (${rollbackSnap.previousExpenses?.length || 0} items)`}
              >
                {rollingBack ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                <span className="hidden sm:inline">
                  {isUrdu ? 'آخری امپورٹ واپس لیں' : 'Rollback Last Import'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close Importer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Stepper Bar */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200/60 dark:border-white/10 bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-xs font-bold">
            {[
              { id: 1, en: '1. Select File', ur: '1. فائل منتخب کریں' },
              { id: 2, en: '2. Parse & Map', ur: '2. اسکین و کالم میپ' },
              { id: 3, en: '3. Preview & Diff', ur: '3. جائزہ اور موازنہ' },
              { id: 4, en: '4. Saved', ur: '4. مکمل' },
            ].map((s) => (
              <div
                key={s.id}
                className={`px-3 py-1 rounded-full whitespace-nowrap transition-all ${
                  step === s.id
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : step > s.id
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {isUrdu ? s.ur : s.en}
              </div>
            ))}
          </div>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs sm:text-sm font-bold flex items-center gap-2 shrink-0">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Body */}
        <div ref={stepContainerRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* ─── STEP 1: Select Month & File ─── */}
          {step === 1 && (
            <div className="space-y-5 max-w-3xl mx-auto">
              {/* Target Month Calendar Picker & Template Row */}
              <div className="glass-card p-4 rounded-2xl border border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-4 relative z-20">
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <MonthCalendarPicker
                    selectedMonth={targetMonth}
                    selectedYear={targetYear}
                    activeAdminMonth={selectedMonth}
                    activeAdminYear={selectedYear}
                    existingExpenses={existingExpenses}
                    onChange={(m, y) => {
                      setTargetMonth(m)
                      setTargetYear(y)
                    }}
                  />
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold" dir="ltr">
                    {isUrdu
                      ? `موجودہ اخراجات: ${stats.existingMonthCount} (${fmtPKR(stats.existingMonthTotal)})`
                      : `Existing rows: ${stats.existingMonthCount} (${fmtPKR(stats.existingMonthTotal)})`}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => downloadSampleTemplateXLSX()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-300/70 text-xs font-black transition-colors cursor-pointer"
                >
                  <Download size={15} />
                  <span>{isUrdu ? 'نمونہ ایکسل ٹیمپلیٹ' : 'Download Sample Excel Template'}</span>
                </button>
              </div>

              {/* Drag & Drop Upload Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  const dropped = e.dataTransfer?.files?.[0]
                  if (dropped) handleFileSelected(dropped)
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-3xl border-2 border-dashed p-8 sm:p-12 text-center transition-all ${
                  dragActive
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 scale-[1.01]'
                    : 'border-slate-300 dark:border-slate-700 hover:border-emerald-500 hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp,.pdf,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0]
                    if (picked) handleFileSelected(picked)
                    e.target.value = ''
                  }}
                />
                <div className="mx-auto size-16 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-indigo-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-4">
                  <Upload size={30} />
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  {isUrdu ? 'فائل یہاں ڈراپ کریں یا منتخب کرنے کے لیے کلک کریں' : 'Drag & drop your expense sheet or click to browse'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                  {isUrdu
                    ? 'ایکسل (.xlsx, .xls, .csv)، اسکرین شاٹ/تصویر (.jpg, .png, .webp)، یا PDF (زیادہ سے زیادہ 10 MB)'
                    : 'Excel (.xlsx, .xls, .csv), Screenshot / Image (.jpg, .png, .webp), or PDF (Max 10 MB)'}
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100/80 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <FileSpreadsheet size={13} /> SheetJS (100% Free Local)
                  </span>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-indigo-100/80 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <Sparkles size={13} /> AI Vision (Optional)
                  </span>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-100/80 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <ImageIcon size={13} /> Offline OCR Fallback
                  </span>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <FileText size={13} /> PDF Support
                  </span>
                </div>
              </div>

              {/* Collapsible AI Vision Settings */}
              <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowVisionSettings((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between text-xs sm:text-sm font-black text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                    <span className="flex items-center gap-2 flex-wrap">
                      <Settings2 size={16} className="text-indigo-500 shrink-0" />
                      <span>{isUrdu ? 'AI ویژن سیٹنگز (اختیاری)' : 'AI Vision Settings (Optional)'}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        !preferOCR && visionSource !== 'none'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}>
                        {preferOCR || visionSource === 'none'
                          ? '⚪ Offline OCR Mode'
                          : visionSource === 'session'
                          ? '🟢 AI Vision Ready (Session Key)'
                          : visionSource === 'device'
                          ? '🟢 AI Vision Ready (Device Key)'
                          : '🟢 AI Vision Ready (Env Key)'}
                      </span>
                    </span>
                    {showVisionSettings ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {showVisionSettings && (
                    <div className="p-4 pt-2 border-t border-slate-200/60 dark:border-white/10 space-y-3 text-xs">
                      <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                        <strong>Security Note:</strong> Keys default to <strong>sessionStorage</strong> (cleared when this tab closes) and are never committed to source control. For admin-only builds, keep <code>VITE_GEMINI_API_KEY</code> in <code>.env.local</code>.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Gemini API Key</label>
                          <div className="relative">
                            <input
                              type={showVisionKey ? 'text' : 'password'}
                              value={visionKeyInput}
                              onChange={(e) => {
                                setVisionKeyInput(e.target.value)
                                setKeyTestResult(null)
                              }}
                              placeholder={visionSource === 'env' ? 'Using .env.local key (hidden)' : 'AIza... (leave empty for offline OCR)'}
                              dir="ltr"
                              className="w-full pl-3 pr-9 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowVisionKey((v) => !v)}
                              aria-label={showVisionKey ? 'Hide API Key' : 'Show API Key'}
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showVisionKey ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                          <a
                            href="https://aistudio.google.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            <span>Get a key at Google AI Studio</span>
                            <ExternalLink size={11} />
                          </a>
                        </div>
                        <div>
                          <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">Model Name</label>
                          <input
                            type="text"
                            value={visionModelInput}
                            onChange={(e) => {
                              setVisionModelInput(e.target.value)
                              setKeyTestResult(null)
                            }}
                            dir="ltr"
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rememberOnDevice}
                            onChange={(e) => setRememberOnDevice(e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Remember key in this browser (localStorage) — private admin PC only</span>
                        </label>
                        <label className="flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={preferOCR}
                            onChange={(e) => setPreferOCR(e.target.checked)}
                            className="rounded text-indigo-600"
                          />
                          <span>Force zero-key offline OCR (tesseract.js) even if a key is set</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleSaveVisionConfig}
                          className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                        >
                          {rememberOnDevice ? 'Save on Device' : 'Save for Session'}
                        </button>
                        <button
                          type="button"
                          onClick={handleTestVisionKey}
                          disabled={testingKey}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold cursor-pointer"
                        >
                          {testingKey ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />}
                          <span>{testingKey ? 'Testing...' : 'Test Key'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearVisionConfig}
                          className="px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                        >
                          Clear Key
                        </button>
                      </div>

                      {keyTestResult && (
                        <div
                          dir="ltr"
                          className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-2 border ${
                            keyTestResult.ok
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300/70'
                              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-300/70'
                          }`}
                        >
                          {keyTestResult.ok ? <CheckCircle2 size={14} className="shrink-0" /> : <AlertTriangle size={14} className="shrink-0" />}
                          <span>{keyTestResult.ok ? `✓ ${keyTestResult.message}` : keyTestResult.message}</span>
                        </div>
                      )}
                    </div>
                  )}
              </div>
            </div>
          )}

          {/* ─── STEP 2: Parsing Progress & Spreadsheet Column Mapping ─── */}
          {step === 2 && (
            <div className="space-y-5 max-w-3xl mx-auto">
              {parsing ? (
                <div className="glass-card p-10 rounded-3xl text-center space-y-4">
                  <Loader2 size={38} className="mx-auto text-emerald-600 animate-spin" />
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    {parseProgress.stage || 'Analyzing file...'}
                  </h3>
                  <div className="w-full max-w-md mx-auto h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
                      style={{ width: `${Math.max(8, parseProgress.pct || 10)}%` }}
                    />
                  </div>
                  <p className="text-xs font-mono text-slate-500" dir="ltr">
                    {file?.name} • {parseProgress.pct || 0}%
                  </p>
                </div>
              ) : (
                workbookState && sheetInspect && (
                  <div className="glass-card p-5 rounded-2xl border border-slate-200/80 dark:border-white/10 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-black text-slate-900 dark:text-white">
                          {isUrdu ? 'ورک بک اور کالم میپنگ' : 'Workbook Sheet & Column Mapping'}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {file?.name} — {stagedItems.length} {isUrdu ? 'آئٹمز ملے' : 'items detected'}
                        </p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-black uppercase ${
                        sheetInspect.confidence === 'high'
                          ? 'bg-emerald-100 text-emerald-800'
                          : sheetInspect.confidence === 'medium'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}>
                        {sheetInspect.confidence} confidence
                      </span>
                    </div>

                    {workbookState.sheetNames.length > 1 && (
                      <div>
                        <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                          Select Worksheet Tab
                        </label>
                        <select
                          value={activeSheetName}
                          onChange={(e) => handleSheetChange(e.target.value)}
                          className="w-full sm:w-auto px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        >
                          {workbookState.sheetNames.map((sn) => (
                            <option key={sn} value={sn}>{sn}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">Header Row #</label>
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, sheetInspect.rows.length)}
                          value={sheetInspect.headerRowIndex + 1}
                          onChange={(e) => handleHeaderRowChange(Number(e.target.value) - 1)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono"
                        />
                      </div>
                      {['name', 'amount', 'category', 'date', 'note'].map((field) => (
                        <div key={field}>
                          <label className="block text-[11px] font-bold text-slate-500 mb-1 capitalize">
                            {field} {field === 'name' || field === 'amount' ? '*' : '(optional)'}
                          </label>
                          <select
                            value={sheetInspect.columnMap[field]}
                            onChange={(e) => handleColumnMapChange(field, e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                          >
                            <option value={-1}>— Not mapped —</option>
                            {sheetInspect.headers.map((h, i) => (
                              <option key={`${field}_${i}`} value={i}>{h}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-between pt-3 border-t border-slate-200/70 dark:border-white/10">
                      <button
                        type="button"
                        onClick={resetImporter}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                      >
                        <ArrowLeft size={14} /> Change File
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                      >
                        Continue to Preview <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}

          {/* ─── STEP 3: Interactive Staging, Preview & Diff Table ─── */}
          {step === 3 && (
            <div className="space-y-4">
              {/* Fallback notice with quick AI Vision key button */}
              {fallbackNotice && (
                <div className="px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300/70 text-amber-800 dark:text-amber-200 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>{fallbackNotice}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1)
                      setShowVisionSettings(true)
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black cursor-pointer shrink-0"
                  >
                    <Settings2 size={12} /> Configure AI Vision Key
                  </button>
                </div>
              )}

              {/* Collapsible Raw OCR Text Inspector */}
              {ocrRawText && (
                <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-white/10 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRawOcr((v) => !v)}
                    className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <span>Raw OCR Text ({ocrRawText.split(/\r?\n/).filter((l) => l.trim()).length} lines detected)</span>
                    {showRawOcr ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  {showRawOcr && (
                    <pre
                      dir="ltr"
                      className="max-h-40 overflow-auto p-3 pt-1 text-[11px] font-mono text-slate-700 dark:text-slate-200 bg-slate-50/80 dark:bg-slate-950/60 border-t border-slate-200/60 dark:border-white/10 whitespace-pre-wrap"
                    >
                      {ocrRawText}
                    </pre>
                  )}
                </div>
              )}

              {/* KPI Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                <div className="glass-card p-3 rounded-2xl border border-emerald-300/60 dark:border-emerald-800/60">
                  <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                    {isUrdu ? 'نیا' : 'New'}
                  </span>
                  <p className="text-lg font-black text-emerald-700 dark:text-emerald-300 font-mono">{stats.newCount}</p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-amber-300/60 dark:border-amber-800/60">
                  <span className="text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
                    {isUrdu ? 'اپڈیٹ' : 'Updates'}
                  </span>
                  <p className="text-lg font-black text-amber-700 dark:text-amber-300 font-mono">{stats.updateCount}</p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-slate-200 dark:border-white/10">
                  <span className="text-[10px] font-black uppercase text-slate-500">
                    {isUrdu ? 'یکساں' : 'Unchanged'}
                  </span>
                  <p className="text-lg font-black text-slate-600 dark:text-slate-300 font-mono">{stats.unchangedCount}</p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-rose-300/60 dark:border-rose-800/60">
                  <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400">
                    {isUrdu ? 'توجہ طلب' : 'Flagged'}
                  </span>
                  <p className="text-lg font-black text-rose-700 dark:text-rose-300 font-mono">{stats.checkCount}</p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-blue-200 dark:border-blue-800/60">
                  <span className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400">
                    {isUrdu ? 'امپورٹ رقم' : 'Imported Sum'}
                  </span>
                  <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white font-mono mt-1" dir="ltr">
                    {fmtPKR(stats.includedSum)}
                  </p>
                </div>
                <div className={`glass-card p-3 rounded-2xl border ${
                  hasMathDiscrepancy
                    ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/30'
                    : 'border-slate-200 dark:border-white/10'
                }`}>
                  <span className="text-[10px] font-black uppercase text-slate-500">
                    {isUrdu ? 'شیٹ فرق' : 'Stated Δ'}
                  </span>
                  <p className={`text-xs sm:text-sm font-black font-mono mt-1 ${
                    hasMathDiscrepancy ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-400'
                  }`} dir="ltr">
                    {hasStatedTotal ? `${statedDelta >= 0 ? '+' : ''}${Math.round(statedDelta).toLocaleString('en-PK')}` : '—'}
                  </p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-indigo-300/60 dark:border-indigo-800/60 col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-black uppercase text-indigo-600 dark:text-indigo-400">
                    {isUrdu ? 'متوقع کل خرچ' : 'Projected Total'}
                  </span>
                  <p className="text-xs sm:text-sm font-black text-indigo-700 dark:text-indigo-300 font-mono mt-1" dir="ltr">
                    {fmtPKR(stats.projectedMonthTotal)}
                  </p>
                </div>
              </div>

              {/* Math Discrepancy Warning */}
              {hasMathDiscrepancy && (
                <div className="px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-start gap-2.5">
                  <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                  <div>
                    <p className="font-black">
                      {isUrdu ? 'حساب میں فرق ملا!' : 'Math Reconciliation Warning!'}
                    </p>
                    <p className="mt-0.5 font-mono" dir="ltr">
                      Included Items Sum ({fmtPKR(stats.includedSum)}) ≠ Sheet Stated Total ({fmtPKR(statedTotal)}) — Difference: {statedDelta >= 0 ? '+' : ''}{fmtPKR(statedDelta)}. Check missed/duplicate rows before committing.
                    </p>
                  </div>
                </div>
              )}

              {/* Import Mode + Optional Column Mapper Toggle */}
              <div className="glass-card p-3.5 rounded-2xl border border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      setImportMode('merge')
                      setReplaceConfirmed(false)
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      importMode === 'merge'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isUrdu ? 'سمارٹ مرج (محفوظ)' : 'Smart Merge / Upsert (Safe)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('replace')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      importMode === 'replace'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isUrdu ? 'پورا مہینہ تبدیل کریں' : 'Replace Entire Month'}
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {sheetInspect && (
                    <button
                      type="button"
                      onClick={() => setShowColumnMapper((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      <Settings2 size={14} /> Column Mapping
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddBlankRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary dark:text-emerald-300 text-xs font-black cursor-pointer"
                  >
                    <Plus size={14} /> {isUrdu ? 'نیا آئٹم شامل کریں' : 'Add Missing Row'}
                  </button>
                </div>
              </div>

              {/* Destructive Mode Confirmation */}
              {importMode === 'replace' && (
                <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-800 dark:text-rose-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceConfirmed}
                    onChange={(e) => setReplaceConfirmed(e.target.checked)}
                    className="mt-0.5 size-4 rounded accent-rose-600 shrink-0"
                  />
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <ShieldAlert size={15} className="shrink-0" />
                    I understand this deletes <strong>{stats.existingMonthCount}</strong> existing expenses for <strong>{targetMonthKey}</strong> and replaces them with the <strong>{stats.includedCount}</strong> selected rows above. (A JSON rollback backup is saved automatically.)
                  </span>
                </label>
              )}

              {/* Collapsible Inline Column Mapper for Spreadsheets */}
              {showColumnMapper && workbookState && sheetInspect && (
                <div className="glass-card p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-800/60 grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
                  {workbookState.sheetNames.length > 1 && (
                    <select
                      value={activeSheetName}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"
                    >
                      {workbookState.sheetNames.map((sn) => (
                        <option key={sn} value={sn}>{sn}</option>
                      ))}
                    </select>
                  )}
                  {['name', 'amount', 'category', 'date', 'note'].map((field) => (
                    <select
                      key={field}
                      value={sheetInspect.columnMap[field]}
                      onChange={(e) => handleColumnMapChange(field, e.target.value)}
                      className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"
                      aria-label={`Map ${field}`}
                    >
                      <option value={-1}>{field}: —</option>
                      {sheetInspect.headers.map((h, i) => (
                        <option key={`${field}_m_${i}`} value={i}>{field}: {h}</option>
                      ))}
                    </select>
                  ))}
                </div>
              )}

              {/* Optional monthly_records Summary Sync */}
              {(detectedSummary.openingBalance !== null || detectedSummary.monthlyCollection !== null) && (
                <div className="glass-card p-3.5 rounded-2xl border border-cyan-300/70 dark:border-cyan-800/60 space-y-2">
                  <p className="text-xs font-black text-cyan-800 dark:text-cyan-300">
                    {isUrdu ? 'ماہانہ خلاصہ ریکارڈ اپڈیٹ (اختیاری)' : 'Optional Monthly Summary Sync (monthly_records)'}
                  </p>
                  <div className="flex flex-wrap gap-4 text-xs">
                    {detectedSummary.openingBalance !== null && (
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={syncOpening}
                          onChange={(e) => setSyncOpening(e.target.checked)}
                          className="rounded accent-cyan-600"
                        />
                        <span>
                          Opening Balance:{' '}
                          <span className="font-mono text-slate-500" dir="ltr">
                            {fmtPKR(existingRecord?.openingBalance ?? 0)}
                          </span>{' '}
                          →{' '}
                          <span className="font-mono font-black text-cyan-700 dark:text-cyan-300" dir="ltr">
                            {fmtPKR(detectedSummary.openingBalance)}
                          </span>
                        </span>
                      </label>
                    )}
                    {detectedSummary.monthlyCollection !== null && (
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={syncCollection}
                          onChange={(e) => setSyncCollection(e.target.checked)}
                          className="rounded accent-cyan-600"
                        />
                        <span>
                          Monthly Collection:{' '}
                          <span className="font-mono text-slate-500" dir="ltr">
                            {fmtPKR(existingRecord?.monthlyCollection ?? 0)}
                          </span>{' '}
                          →{' '}
                          <span className="font-mono font-black text-cyan-700 dark:text-cyan-300" dir="ltr">
                            {fmtPKR(detectedSummary.monthlyCollection)}
                          </span>
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Mobile View Switcher (only when previewUrl exists) */}
              {previewUrl && (
                <div className="flex lg:hidden p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setMobilePane('items')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 ${
                      mobilePane === 'items' ? 'bg-white dark:bg-slate-900 shadow-xs text-primary' : 'text-slate-500'
                    }`}
                  >
                    <ListChecks size={14} /> Items ({diffRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobilePane('preview')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 ${
                      mobilePane === 'preview' ? 'bg-white dark:bg-slate-900 shadow-xs text-primary' : 'text-slate-500'
                    }`}
                  >
                    <Eye size={14} /> File Preview
                  </button>
                </div>
              )}

              {/* Split View (Image/PDF Preview + Editable Table) */}
              <div className={`grid gap-4 ${previewUrl ? 'lg:grid-cols-[minmax(280px,36%)_1fr]' : 'grid-cols-1'}`}>
                {previewUrl && (
                  <div className={`${mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'} flex-col glass-card rounded-2xl border border-slate-200/80 dark:border-white/10 overflow-hidden max-h-[520px]`}>
                    <div className="px-3 py-2 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between text-xs font-bold bg-slate-50/80 dark:bg-slate-950/40">
                      <span className="truncate max-w-[180px]" dir="ltr">{file?.name}</span>
                      {fileKind === 'image' && (
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => setPreviewZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
                            <ZoomOut size={14} />
                          </button>
                          <span className="font-mono text-[10px] w-9 text-center">{Math.round(previewZoom * 100)}%</span>
                          <button type="button" onClick={() => setPreviewZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
                            <ZoomIn size={14} />
                          </button>
                          <button type="button" onClick={() => setPreviewZoom(1)} className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer">
                            <RefreshCw size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 overflow-auto p-2 bg-slate-100/70 dark:bg-slate-950/70">
                      {fileKind === 'pdf' ? (
                        <iframe src={previewUrl} title="PDF Preview" className="w-full h-[440px] rounded-lg bg-white" />
                      ) : (
                        <img
                          src={previewUrl}
                          alt="Uploaded Expense Sheet"
                          loading="lazy"
                          decoding="async"
                          className="rounded-lg shadow-sm transition-transform origin-top-left"
                          style={{ transform: `scale(${previewZoom})`, maxWidth: 'none', width: '100%' }}
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Editable Diff Table */}
                <div className={`${previewUrl && mobilePane === 'preview' ? 'hidden lg:block' : 'block'} glass-card rounded-2xl border border-slate-200/80 dark:border-white/10 overflow-hidden`}>
                  <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                    <table className="w-full text-xs text-left min-w-[780px]">
                      <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-800/95 backdrop-blur text-[10px] uppercase font-black text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="p-2.5 w-8 text-center">
                            <input
                              type="checkbox"
                              checked={diffRows.length > 0 && diffRows.every((r) => r.included)}
                              onChange={(e) => handleToggleAll(e.target.checked)}
                              className="rounded accent-emerald-600"
                              aria-label="Toggle all rows"
                            />
                          </th>
                          <th className="p-2.5 w-28">Status</th>
                          <th className="p-2.5 min-w-[190px]">Item Name (max 100)</th>
                          <th className="p-2.5 w-32">Category</th>
                          <th className="p-2.5 w-32">Amount (PKR)</th>
                          <th className="p-2.5 w-32">Date</th>
                          <th className="p-2.5 min-w-[140px]">Note</th>
                          <th className="p-2.5 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {diffRows.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-8 text-center text-slate-400 font-semibold">
                              No items extracted yet. Click <strong>Add Missing Row</strong> to enter rows manually or adjust column mapping.
                            </td>
                          </tr>
                        ) : (
                          diffRows.map((row) => (
                            <tr
                              key={row.id}
                              className={`transition-colors ${
                                row.status === 'CHECK'
                                  ? 'bg-rose-50/50 dark:bg-rose-950/20'
                                  : row.status === 'UPDATE'
                                  ? 'bg-amber-50/40 dark:bg-amber-950/15'
                                  : row.status === 'UNCHANGED'
                                  ? 'opacity-65'
                                  : 'hover:bg-slate-50/80 dark:hover:bg-white/5'
                              }`}
                            >
                              <td className="p-2 text-center align-top pt-3">
                                <input
                                  type="checkbox"
                                  checked={Boolean(row.included)}
                                  onChange={(e) => updateRowField(row.id, 'included', e.target.checked)}
                                  className="rounded accent-emerald-600"
                                />
                              </td>
                              <td className="p-2 align-top pt-2.5 space-y-1">
                                {statusBadge(row.status)}
                                {row.status === 'UPDATE' && row.existingMatch && (
                                  <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300 leading-tight" dir="ltr">
                                    {Number(row.existingMatch.amount).toLocaleString()} → {Number(row.amount || 0).toLocaleString()}
                                    <br />
                                    ({row.deltaAmount >= 0 ? '+' : ''}{Number(row.deltaAmount).toLocaleString()})
                                  </div>
                                )}
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="text"
                                  maxLength={100}
                                  value={row.name}
                                  onChange={(e) => updateRowField(row.id, 'name', e.target.value)}
                                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                                <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px]">
                                  <span className="text-slate-400 font-mono">{(row.name || '').length}/100</span>
                                  {row.warnings && row.warnings.length > 0 && (
                                    <span className="text-rose-600 dark:text-rose-400 font-semibold truncate max-w-[160px]" title={row.warnings.join(' | ')}>
                                      {row.warnings[0]}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-2 align-top">
                                <select
                                  value={row.category}
                                  onChange={(e) => updateRowField(row.id, 'category', e.target.value)}
                                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold"
                                >
                                  {ADMIN_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  dir="ltr"
                                  value={row.amount}
                                  onChange={(e) => updateRowField(row.id, 'amount', e.target.value)}
                                  className={`w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border font-mono font-bold outline-none focus:ring-2 focus:ring-emerald-500 ${
                                    !(Number(row.amount) > 0)
                                      ? 'border-rose-400 text-rose-600'
                                      : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                                  }`}
                                />
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="date"
                                  dir="ltr"
                                  value={row.date}
                                  onChange={(e) => updateRowField(row.id, 'date', e.target.value)}
                                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                                />
                              </td>
                              <td className="p-2 align-top">
                                <input
                                  type="text"
                                  value={row.description || ''}
                                  onChange={(e) => updateRowField(row.id, 'description', e.target.value)}
                                  placeholder="Optional note"
                                  className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                                />
                              </td>
                              <td className="p-2 align-top text-center pt-2.5">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRow(row.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                  title="Remove row"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ─── STEP 4: Commit Result & Recovery ─── */}
          {step === 4 && commitResult && (
            <div className="max-w-xl mx-auto py-6 text-center space-y-5">
              <div className="mx-auto size-16 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-lg">
                <CheckCircle2 size={36} />
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  {isUrdu ? 'اخراجات کامیابی سے محفوظ ہو گئے!' : 'Expense Sheet Imported Successfully!'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1" dir="ltr">
                  {targetMonthKey} • {importMode === 'replace' ? 'Replace Entire Month' : 'Smart Merge / Upsert'}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="glass-card p-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60">
                  <span className="text-[10px] font-black uppercase text-emerald-600">Added</span>
                  <p className="text-2xl font-black font-mono text-emerald-700 dark:text-emerald-300">{commitResult.addedCount}</p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-amber-200 dark:border-amber-800/60">
                  <span className="text-[10px] font-black uppercase text-amber-600">Updated</span>
                  <p className="text-2xl font-black font-mono text-amber-700 dark:text-amber-300">{commitResult.updatedCount}</p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-rose-200 dark:border-rose-800/60">
                  <span className="text-[10px] font-black uppercase text-rose-600">Deleted</span>
                  <p className="text-2xl font-black font-mono text-rose-700 dark:text-rose-300">{commitResult.deletedCount}</p>
                </div>
                <div className="glass-card p-3 rounded-2xl border border-slate-200 dark:border-white/10">
                  <span className="text-[10px] font-black uppercase text-slate-500">Skipped</span>
                  <p className="text-2xl font-black font-mono text-slate-600 dark:text-slate-300">{commitResult.skippedCount}</p>
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {commitResult.recordUpdated && 'Monthly summary record (monthly_records) synced. '}
                {commitResult.logSaved
                  ? 'Audit log saved to expense_import_logs.'
                  : 'Tip: Publish the updated firestore.rules to enable expense_import_logs audit entries.'}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadJSONFile(
                      commitResult.rollbackSnapshot,
                      `rollback_backup_${targetMonthKey.replace(/\s+/g, '_')}.json`
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black cursor-pointer"
                >
                  <Download size={15} /> Download Backup JSON
                </button>
                <button
                  type="button"
                  onClick={handleRollback}
                  disabled={rollingBack}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border border-amber-300/70 text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {rollingBack ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
                  Undo / Rollback Import
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                >
                  <Check size={15} /> Done
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        {step === 3 && (
          <div className="px-4 sm:px-6 py-3 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={resetImporter}
              disabled={committing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft size={14} /> {isUrdu ? 'نئی فائل' : 'Start Over'}
            </button>

            <div className="flex items-center gap-3 flex-wrap">
              {committing && (
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-700 dark:text-emerald-300">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Saving {commitProgress}%</span>
                </div>
              )}
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing || (importMode === 'replace' && !replaceConfirmed) || (stats.includedCount === 0 && !syncOpening && !syncCollection)}
                className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  importMode === 'replace'
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/25'
                    : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-emerald-600/25'
                }`}
              >
                {committing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                <span>
                  {importMode === 'replace'
                    ? `Replace ${targetMonthKey} (${stats.includedCount} rows)`
                    : `Save ${stats.includedCount} Changes to ${targetMonthKey}`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
