// src/components/MonthCalendarPicker.jsx
// Sleek frosted-glass 12-month calendar picker with live per-month expense indicators,
// keyboard navigation, Light/Dark theme support, and bilingual English/Urdu (RTL) labels.

import { useState, useEffect, useMemo, useRef } from 'react'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, RotateCcw, Sparkles } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import { URDU_MONTHS } from '../utils/translations'
import { MONTHS } from '../utils/expenseSheetParser'

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MIN_YEAR = 2020
const MAX_YEAR = 2035

const fmtPKR = (n) => `PKR ${Math.round(Number(n || 0)).toLocaleString('en-PK')}`

export default function MonthCalendarPicker({
  selectedMonth,
  selectedYear,
  activeAdminMonth,
  activeAdminYear,
  existingExpenses = [],
  onChange,
}) {
  const { lang } = useLanguage()
  const isUrdu = lang === 'ur'

  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(Number(selectedYear) || new Date().getFullYear())
  const containerRef = useRef(null)
  const gridRef = useRef(null)

  const now = new Date()
  const currentRealMonth = MONTHS[now.getMonth()]
  const currentRealYear = now.getFullYear()

  // Close popover on outside click or Escape key
  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  // Build live lookup map of { "October 2026": { count: 11, total: 273364 } }
  const monthStatsMap = useMemo(() => {
    const map = new Map()
    for (const exp of existingExpenses || []) {
      const key = String(exp?.month || '').trim()
      if (!key) continue
      const prev = map.get(key) || { count: 0, total: 0 }
      prev.count += 1
      prev.total += Number(exp?.amount || 0)
      map.set(key, prev)
    }
    return map
  }, [existingExpenses])

  const selectedKey = `${selectedMonth} ${selectedYear}`
  const selectedStats = monthStatsMap.get(selectedKey) || { count: 0, total: 0 }

  const handleSelectMonth = (monthName, yearVal = viewYear) => {
    if (onChange) onChange(monthName, yearVal)
    setOpen(false)
  }

  const handleGridKeyDown = (e, idx) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const stepMap = {
      ArrowLeft: isUrdu ? 1 : -1,
      ArrowRight: isUrdu ? -1 : 1,
      ArrowUp: -3,
      ArrowDown: 3,
    }
    const nextIdx = idx + stepMap[e.key]
    if (nextIdx >= 0 && nextIdx < 12) {
      const buttons = gridRef.current?.querySelectorAll('button[data-month-idx]')
      buttons?.[nextIdx]?.focus()
    } else if (nextIdx < 0 && viewYear > MIN_YEAR) {
      setViewYear((y) => y - 1)
    } else if (nextIdx >= 12 && viewYear < MAX_YEAR) {
      setViewYear((y) => y + 1)
    }
  }

  const monthDisplayLabel = isUrdu
    ? `${URDU_MONTHS[selectedMonth] || selectedMonth} ${selectedYear}`
    : `${selectedMonth} ${selectedYear}`

  return (
    <div ref={containerRef} className="relative w-full sm:w-auto">
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => {
          if (!open && selectedYear) setViewYear(Number(selectedYear))
          setOpen((o) => !o)
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="w-full sm:w-auto min-w-[260px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-slate-50/90 hover:bg-white dark:bg-slate-800/90 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-white/15 shadow-xs transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="size-8 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <Calendar size={16} />
          </span>
          <div className={`min-w-0 ${isUrdu ? 'text-right' : 'text-left'}`}>
            <span className="block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none">
              {isUrdu ? 'ٹارگٹ مہینہ' : 'Target Month'}
            </span>
            <span className="block text-sm font-black text-slate-900 dark:text-white leading-tight mt-0.5 truncate" dir={isUrdu ? 'rtl' : 'ltr'}>
              {monthDisplayLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            dir="ltr"
            className={`hidden min-[420px]:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
              selectedStats.count > 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
                : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-700/60 dark:text-slate-400 dark:border-slate-600'
            }`}
          >
            {selectedStats.count > 0
              ? `${selectedStats.count} rows • ${fmtPKR(selectedStats.total)}`
              : isUrdu ? 'کوئی ریکارڈ نہیں' : 'No records yet'}
          </span>
          <ChevronDown
            size={16}
            className={`text-slate-500 dark:text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {/* Popover Calendar Grid */}
      {open && (
        <div
          role="dialog"
          aria-label={isUrdu ? 'مہینہ اور سال منتخب کریں' : 'Choose Target Month and Year'}
          className={`absolute top-full mt-2 z-50 w-full min-w-[280px] sm:w-[340px] max-w-[calc(100vw-2rem)] glass-panel rounded-3xl p-4 shadow-2xl border border-white/80 dark:border-white/15 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl transition-all ${
            isUrdu ? 'right-0' : 'left-0'
          }`}
        >
          {/* Year Navigation Header */}
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-slate-200/70 dark:border-white/10" dir="ltr">
            <button
              type="button"
              onClick={() => setViewYear((y) => Math.max(MIN_YEAR, y - 1))}
              disabled={viewYear <= MIN_YEAR}
              aria-label="Previous Year"
              className="size-8 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <ChevronLeft size={18} />
            </button>

            <span className="text-base font-black font-mono text-slate-900 dark:text-white tracking-wide">
              {viewYear}
            </span>

            <button
              type="button"
              onClick={() => setViewYear((y) => Math.min(MAX_YEAR, y + 1))}
              disabled={viewYear >= MAX_YEAR}
              aria-label="Next Year"
              className="size-8 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          {/* 3×4 Month Grid */}
          <div ref={gridRef} className="grid grid-cols-3 gap-2">
            {MONTHS.map((mName, idx) => {
              const key = `${mName} ${viewYear}`
              const st = monthStatsMap.get(key)
              const hasData = st && st.count > 0
              const isSelected = mName === selectedMonth && Number(viewYear) === Number(selectedYear)
              const isCurrentReal = mName === currentRealMonth && Number(viewYear) === currentRealYear
              const label = isUrdu ? (URDU_MONTHS[mName] || mName) : SHORT_MONTHS[idx]

              return (
                <button
                  key={mName}
                  type="button"
                  data-month-idx={idx}
                  onClick={() => handleSelectMonth(mName, viewYear)}
                  onKeyDown={(e) => handleGridKeyDown(e, idx)}
                  title={
                    hasData
                      ? `${mName} ${viewYear}: ${st.count} expenses (${fmtPKR(st.total)})`
                      : `${mName} ${viewYear}: No expenses recorded yet`
                  }
                  className={`relative px-2 py-2.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-xs font-extrabold transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                    isSelected
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 border border-emerald-500'
                      : isCurrentReal
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/30 text-slate-900 dark:text-white border-2 border-emerald-500/70 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                      : 'bg-slate-50/90 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className={isUrdu ? 'font-urdu text-[13px]' : 'tracking-wide'}>{label}</span>

                  {/* Existing Data / Now Indicator */}
                  {hasData ? (
                    <span
                      dir="ltr"
                      className={`inline-flex items-center gap-1 px-1.5 py-px rounded-full text-[9px] font-mono font-black ${
                        isSelected
                          ? 'bg-white/25 text-white'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
                      }`}
                    >
                      <span className={`size-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-emerald-500'}`} />
                      {st.count}
                    </span>
                  ) : isCurrentReal ? (
                    <span
                      className={`text-[9px] font-bold ${
                        isSelected ? 'text-emerald-100' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {isUrdu ? 'موجودہ' : 'Now'}
                    </span>
                  ) : (
                    <span className="h-[14px]" />
                  )}
                </button>
              )
            })}
          </div>

          {/* Quick Footer Actions */}
          <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => {
                setViewYear(currentRealYear)
                handleSelectMonth(currentRealMonth, currentRealYear)
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 cursor-pointer transition-colors"
            >
              <Sparkles size={12} />
              <span>{isUrdu ? 'موجودہ مہینہ' : 'Current Month'}</span>
            </button>

            {activeAdminMonth && activeAdminYear && (
              <button
                type="button"
                onClick={() => {
                  const y = Number(activeAdminYear)
                  setViewYear(y)
                  handleSelectMonth(activeAdminMonth, y)
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
              >
                <RotateCcw size={12} />
                <span>{isUrdu ? 'ایڈمن مہینہ' : 'Active Admin Month'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
