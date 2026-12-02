import React, { useState, useEffect, useRef } from 'react'
import {
  LayoutDashboard,
  Droplets,
  BarChart3,
  Receipt,
  Landmark,
  ShieldCheck,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import { animateSidebarFold, animateActivePill } from '../utils/motion'

export function SidebarNav({
  activeSection = 'overview',
  onSelectSection,
  onOpenBankDetails,
  isAdmin = false,
  displayMode = 'detailed',
}) {
  const { lang } = useLanguage()
  const isUrdu = lang === 'ur'

  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('sidebar_collapsed') === 'true'
    }
    return false
  })

  const sidebarRef = useRef(null)
  const pillRef = useRef(null)
  const buttonsRef = useRef({})

  const navItems = [
    {
      id: 'overview',
      labelEn: displayMode === 'simplified' ? 'Simple Summary' : 'Overview & KPIs',
      labelUr: displayMode === 'simplified' ? 'آسان خلاصہ' : 'جائزہ اور انڈیکیٹرز',
      icon: LayoutDashboard,
      targetId: 'overview',
    },
    {
      id: 'water-supply',
      labelEn: 'Water Supply Tracker',
      labelUr: 'پانی کی فراہمی',
      icon: Droplets,
      targetId: 'water-supply',
    },
    ...(displayMode === 'detailed'
      ? [
          {
            id: 'comparison-charts',
            labelEn: 'Comparison & Charts',
            labelUr: 'موازنہ اور گراف چارٹ',
            icon: BarChart3,
            targetId: 'comparison-charts',
          },
        ]
      : []),
    {
      id: 'expense-table',
      labelEn: 'Expense Ledger',
      labelUr: 'تفصیلی خرچ لیجر',
      icon: Receipt,
      targetId: 'expense-table',
    },
    {
      id: 'pay-dues',
      labelEn: 'Pay Dues & Receipts',
      labelUr: 'واجبات ادائیگی و رسید',
      icon: Landmark,
      isAction: true,
      action: onOpenBankDetails,
    },
    ...(isAdmin
      ? [
          {
            id: 'admin-ledger',
            labelEn: 'Super Admin Ledger',
            labelUr: 'سپر ایڈمن لیجر',
            icon: ShieldCheck,
            targetId: 'admin-ledger',
            badge: 'Admin',
          },
        ]
      : []),
    {
      id: 'feedback',
      labelEn: 'Resident Reviews',
      labelUr: 'رہائشی فیڈ بیک',
      icon: MessageSquare,
      targetId: 'feedback',
    },
  ]

  // Toggle fold animation
  const handleToggleFold = () => {
    const nextState = !isCollapsed
    setIsCollapsed(nextState)
    if (typeof window !== 'undefined') {
      localStorage.setItem('sidebar_collapsed', String(nextState))
    }
    animateSidebarFold(sidebarRef.current, nextState)
  }

  // Animate active pill glide when activeSection changes
  useEffect(() => {
    const targetEl = buttonsRef.current[activeSection]
    if (targetEl && pillRef.current) {
      animateActivePill(pillRef.current, targetEl)
    }
  }, [activeSection, isCollapsed])

  const handleNavClick = (item) => {
    if (item.isAction && item.action) {
      item.action()
      return
    }

    if (onSelectSection) {
      onSelectSection(item.id)
    }

    if (item.targetId) {
      const el = document.getElementById(item.targetId)
      if (el) {
        const yOffset = -90 // Account for sticky header
        const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset
        window.scrollTo({ top: y, behavior: 'smooth' })
      }
    }
  }

  return (
    <>
      {/* ─── Desktop Collapsible Icon-Rail Sidebar (lg+) ─── */}
      <aside
        ref={sidebarRef}
        aria-label="Dashboard Navigation Rail"
        style={{ width: isCollapsed ? 76 : 256 }}
        className="hidden lg:flex flex-col sticky top-24 self-start h-[calc(100vh-7rem)] z-30 transition-[width] shrink-0"
      >
        <div className="glass-panel relative flex flex-col justify-between h-full p-2.5 rounded-3xl overflow-hidden shadow-xl border border-white/60 dark:border-white/10 select-none">
          {/* Active Highlight Pill (Glides with GSAP) */}
          <div
            ref={pillRef}
            aria-hidden="true"
            className="absolute left-2.5 right-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/30 pointer-events-none transition-none -z-0"
            style={{ height: 44, top: 0, opacity: 0 }}
          />

          {/* Navigation Links */}
          <div className="space-y-1 relative z-10 overflow-y-auto no-scrollbar">
            {navItems.map((item) => {
              const isActive = activeSection === item.id
              const Icon = item.icon
              const label = isUrdu ? item.labelUr : item.labelEn

              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    buttonsRef.current[item.id] = el
                  }}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  title={label}
                  className={`group relative flex items-center w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'text-white font-extrabold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/60 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <Icon
                    size={19}
                    className={`shrink-0 transition-transform group-hover:scale-110 ${
                      isActive ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />

                  <span
                    className={`sidebar-label ml-3 truncate transition-opacity ${
                      isCollapsed ? 'hidden opacity-0' : 'inline opacity-100'
                    } ${isUrdu ? 'font-urdu mr-3 ml-0' : ''}`}
                  >
                    {label}
                  </span>

                  {/* Admin badge */}
                  {item.badge && !isCollapsed && (
                    <span className="sidebar-label ml-auto text-[10px] uppercase font-mono font-black px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950">
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {/* Fold / Expand Toggle Button */}
          <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/80 relative z-10">
            <button
              type="button"
              onClick={handleToggleFold}
              title={isCollapsed ? (isUrdu ? 'پھیلائیں' : 'Expand Sidebar') : (isUrdu ? 'سمیٹیں' : 'Collapse Sidebar')}
              className="flex items-center justify-center w-full min-h-[40px] px-2 py-2 rounded-2xl text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
            >
              {isCollapsed ? (
                isUrdu ? <ChevronLeft size={18} /> : <ChevronRight size={18} />
              ) : (
                <div className="flex items-center gap-2">
                  {isUrdu ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
                  <span className="sidebar-label text-xs font-extrabold">
                    {isUrdu ? 'سائیڈ بار سمیٹیں' : 'Collapse Sidebar'}
                  </span>
                </div>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* ─── Mobile Compact Floating Bottom Quick-Jump Pill Bar (< lg) ─── */}
      <nav
        aria-label="Mobile Navigation Pill Bar"
        className="lg:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[94vw] px-2.5 py-1.5 rounded-full glass-panel shadow-[0_12px_36px_rgba(0,0,0,0.25)] border border-white/60 dark:border-white/10 flex items-center gap-1 select-none"
      >
        {navItems
          .filter((item) => item.id !== 'admin-ledger' || isAdmin)
          .map((item) => {
            const isActive = activeSection === item.id
            const Icon = item.icon
            const label = isUrdu ? item.labelUr : item.labelEn

            return (
              <button
                key={`mobile-${item.id}`}
                type="button"
                onClick={() => handleNavClick(item)}
                title={label}
                aria-label={label}
                className={`flex items-center justify-center size-10 rounded-full transition-all cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/40 scale-105'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon size={17} />
              </button>
            )
          })}
      </nav>
    </>
  )
}

export default SidebarNav
