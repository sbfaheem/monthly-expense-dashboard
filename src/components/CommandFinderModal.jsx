import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Search,
  X,
  Zap,
  Receipt,
  Droplets,
  Landmark,
  Sun,
  Moon,
  Globe,
  FileSpreadsheet,
  ShieldCheck,
  ArrowRight,
  CornerDownLeft,
} from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import { useTheme } from '../context/themeCore'

export function CommandFinderModal({
  isOpen,
  onClose,
  expenses = [],
  onOpenBankDetails,
  onOpenReceiptUpload,
  onExportCSV,
  onToggleAdmin,
  isAdmin = false,
}) {
  const { lang, setLang } = useLanguage()
  const { isDark, toggleTheme } = useTheme()
  const isUrdu = lang === 'ur'

  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        setQuery('')
        setSelectedIndex(0)
        inputRef.current?.focus()
      }, 20)
      return () => clearTimeout(timer)
    }
  }, [isOpen])

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (isOpen) {
          onClose()
        } else {
          // Open handled by parent or custom event
          window.dispatchEvent(new CustomEvent('open_command_finder'))
        }
      } else if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  // Build Quick Actions
  const quickActions = useMemo(() => {
    return [
      {
        id: 'action-bank',
        type: 'action',
        titleEn: 'Pay Dues / View Community Bank & Raast Details',
        titleUr: 'ماہانہ فنڈز ادائیگی و بینک تفصیلات',
        icon: Landmark,
        category: 'Quick Actions',
        action: () => {
          onClose()
          if (onOpenBankDetails) onOpenBankDetails()
        },
      },
      {
        id: 'action-receipt',
        type: 'action',
        titleEn: 'Upload Payment Receipt (OCR Auto-Match)',
        titleUr: 'ادائیگی کی رسید اپ لوڈ کریں',
        icon: Receipt,
        category: 'Quick Actions',
        action: () => {
          onClose()
          if (onOpenReceiptUpload) onOpenReceiptUpload()
          else if (onOpenBankDetails) onOpenBankDetails()
        },
      },
      {
        id: 'action-theme',
        type: 'action',
        titleEn: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        titleUr: isDark ? 'لائٹ موڈ آن کریں' : 'ڈارک موڈ آن کریں',
        icon: isDark ? Sun : Moon,
        category: 'Quick Actions',
        action: () => {
          toggleTheme()
          onClose()
        },
      },
      {
        id: 'action-lang',
        type: 'action',
        titleEn: isUrdu ? 'Switch to English' : 'اردو میں تبدیل کریں (Switch to Urdu)',
        titleUr: isUrdu ? 'Switch to English' : 'اردو زبان منتخب کریں',
        icon: Globe,
        category: 'Quick Actions',
        action: () => {
          setLang(isUrdu ? 'en' : 'ur')
          onClose()
        },
      },
      {
        id: 'action-csv',
        type: 'action',
        titleEn: 'Export Monthly Statement (CSV)',
        titleUr: 'ماہانہ رپورٹ CSV میں ڈاؤن لوڈ کریں',
        icon: FileSpreadsheet,
        category: 'Quick Actions',
        action: () => {
          onClose()
          if (onExportCSV) onExportCSV()
        },
      },
      ...(isAdmin && onToggleAdmin
        ? [
            {
              id: 'action-admin',
              type: 'action',
              titleEn: 'Exit Super Admin Mode',
              titleUr: 'ایڈمن موڈ بند کریں',
              icon: ShieldCheck,
              category: 'Quick Actions',
              action: () => {
                onClose()
                onToggleAdmin()
              },
            },
          ]
        : []),
    ]
  }, [isDark, isUrdu, isAdmin, toggleTheme, setLang, onOpenBankDetails, onOpenReceiptUpload, onExportCSV, onToggleAdmin, onClose])

  // Filtered Results
  const results = useMemo(() => {
    const q = query.trim().toLowerCase()

    // 1. Matched Actions
    const matchedActions = quickActions.filter(
      (a) =>
        !q ||
        a.titleEn.toLowerCase().includes(q) ||
        a.titleUr.toLowerCase().includes(q)
    )

    // 2. Water Supply Tracker Quick Jump
    const waterSupplyAction =
      !q ||
      'water supply tracker forecast schedule'.includes(q) ||
      'پانی سپلائی'.includes(q)
        ? [
            {
              id: 'action-water-supply',
              type: 'action',
              titleEn: 'Water Supply Tracker & Forecast',
              titleUr: 'پانی کی فراہمی اور پیشگوئی',
              subtitle: isUrdu
                ? 'پانی کے اوقات اور اگلی سپلائی کی پیشگوئی دیکھیں'
                : 'View recorded supply durations & next arrival forecast',
              icon: Droplets,
              category: 'Sections',
              action: () => {
                onClose()
                const el = document.getElementById('water-supply')
                if (el) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              },
            },
          ]
        : []

    // 3. Matched Expenses
    const matchedExpenses = (expenses || [])
      .filter((exp) => {
        if (!q) return true
        const name = (exp.name || '').toLowerCase()
        const cat = (exp.category || '').toLowerCase()
        const amt = String(exp.amount || exp.cost || '')
        return name.includes(q) || cat.includes(q) || amt.includes(q)
      })
      .slice(0, 8)
      .map((exp) => ({
        id: `exp-${exp.id || exp.name}`,
        type: 'expense',
        titleEn: exp.name,
        titleUr: exp.nameUr || exp.name,
        subtitle: `${exp.category || 'Expense'} • PKR ${Number(exp.amount || exp.cost || 0).toLocaleString('en-PK')}`,
        icon: Receipt,
        category: 'Monthly Expenses',
        action: () => {
          onClose()
          const el = document.getElementById('expense-table')
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        },
      }))

    return [...matchedActions, ...waterSupplyAction, ...matchedExpenses]
  }, [query, quickActions, expenses, isUrdu, onClose])

  // Handle keyboard navigation
  const handleKeyDown = (e) => {
    if (results.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + results.length) % results.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = results[selectedIndex]
      if (item && item.action) {
        item.action()
      }
    }
  }

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight Command Finder"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl border border-white/70 dark:border-white/10 text-slate-900 dark:text-slate-100 flex flex-col max-h-[80vh]"
      >
        {/* Search Header Input */}
        <div className="relative flex items-center px-4 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80">
          <Search size={20} className="text-slate-400 shrink-0 ml-1 mr-3" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              isUrdu
                ? 'تلاش کریں: اخراجات، پانی کا شیڈول، یا کوئیک ایکشنز...'
                : 'Search expenses, water schedule, or quick actions...'
            }
            className="w-full bg-transparent text-sm sm:text-base font-semibold outline-none placeholder-slate-400 text-slate-900 dark:text-white"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X size={16} />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
              ESC
            </kbd>
          )}
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="flex-1 overflow-y-auto no-scrollbar p-2.5 sm:p-3 space-y-1"
        >
          {results.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <Zap size={28} className="mx-auto text-slate-400/60" />
              <p className="text-sm font-semibold">
                {isUrdu ? 'کوئی نتیجہ نہیں ملا' : 'No matching results found'}
              </p>
              <p className="text-xs text-slate-500">
                {isUrdu ? 'مختلف الفاظ یا نمبر سے دوبارہ تلاش کریں۔' : 'Try searching for an expense name, water, or action.'}
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === selectedIndex
              const Icon = item.icon

              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => item.action && item.action()}
                  className={`flex items-center justify-between p-3 rounded-2xl cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/30 font-bold'
                      : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold truncate">
                        {isUrdu ? item.titleUr || item.titleEn : item.titleEn}
                      </p>
                      {item.subtitle && (
                        <p
                          className={`text-[11px] truncate ${
                            isSelected ? 'text-white/80' : 'text-slate-400'
                          }`}
                        >
                          {item.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 ml-3">
                    <span
                      className={`text-[10px] uppercase font-mono font-bold px-2 py-0.5 rounded-full ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                    >
                      {item.category}
                    </span>
                    {isSelected ? (
                      <CornerDownLeft size={14} className="text-white shrink-0" />
                    ) : (
                      <ArrowRight size={14} className="text-slate-400 shrink-0" />
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Footer shortcuts hint */}
        <div className="px-4 py-2.5 bg-slate-100/60 dark:bg-slate-900/60 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[10px] font-bold">↑↓</kbd> {isUrdu ? 'نیویگیٹ' : 'navigate'}
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[10px] font-bold">↵</kbd> {isUrdu ? 'منتخب کریں' : 'select'}
            </span>
          </div>
          <span>
            {results.length} {isUrdu ? 'نتائج' : 'results'}
          </span>
        </div>
      </div>
    </div>
  )
}

export default CommandFinderModal
