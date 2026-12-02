import React, { useState, useEffect, useRef } from 'react'
import { motion as Motion, useReducedMotion } from 'framer-motion'
import gsap from 'gsap'
import { Wallet, Receipt, CheckCircle2, AlertTriangle } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'
import RollingOdometer from './RollingOdometer'
import VoiceReadoutButton from './VoiceReadoutButton'
import { soundEffects } from '../utils/soundEffects'

function CollectionGoalRing({ percent = 0, targetGoal = 300000, isUrdu = false }) {
  const circleRef = useRef(null)
  const radius = 15
  const circumference = 2 * Math.PI * radius // ~94.25

  useEffect(() => {
    if (!circleRef.current) return
    const offset = circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference
    gsap.to(circleRef.current, {
      strokeDashoffset: offset,
      duration: 1.1,
      ease: 'power3.out',
    })
  }, [percent, circumference])

  return (
    <div
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-orange-500/10 dark:bg-orange-950/40 border border-orange-500/25 shrink-0 max-w-full"
      title={`${percent}% of PKR ${Number(targetGoal).toLocaleString('en-PK')} target collection`}
    >
      <div className="relative size-7 shrink-0 flex items-center justify-center">
        <svg className="size-7 -rotate-90" viewBox="0 0 36 36">
          <circle
            cx="18"
            cy="18"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            className="text-orange-500/20"
          />
          <circle
            ref={circleRef}
            cx="18"
            cy="18"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference}
            className="text-orange-500 transition-all duration-300"
          />
        </svg>
        <span className="absolute text-[8px] font-mono font-black text-orange-600 dark:text-orange-400">
          {percent}%
        </span>
      </div>
      <div className="flex flex-col text-left whitespace-nowrap">
        <span className="text-[8px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400 leading-tight">
          {isUrdu ? 'ہدف وصولی' : 'Goal Ring'}
        </span>
        <span className="text-[10px] font-mono font-black text-slate-700 dark:text-slate-300 leading-none">
          {percent}%
        </span>
      </div>
    </div>
  )
}

export const SummaryCards = ({
  openingBalance = 0,
  monthlyCollection = 0,
  totalExpense = 0,
  saving = 0,
  totalSaving = 0,
  netCashFlow,
  closingBalance,
  isOverdrawn,
  currency = 'PKR',
  settings = {},
  targetCollection,
  isNoData = false,
  mode = 'detailed', // 'simplified' | 'detailed'
}) => {
  const { lang, t, isRtl } = useLanguage()
  const shouldReduceMotion = useReducedMotion()

  // Views & Card state
  const [is3DDeckView, setIs3DDeckView] = useState(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('dashboard_cards_view')
      if (stored) return stored === '3d'
    }
    return true // Default to 3D Deck view
  })

  const [activeCardIndex, setActiveCardIndex] = useState(0)
  const [isAutoPlay, setIsAutoPlay] = useState(false)
  const [showRipple, setShowRipple] = useState(false)
  const [isMuted, setIsMuted] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('dashboard_sound_muted') === 'true'
    }
    return false
  })

  const lastAdvanceRef = useRef(0)

  const isUrdu = lang === 'ur'
  const displayCurrency = isUrdu ? 'روپے' : currency
  const fmt = (n) => Number(n || 0).toLocaleString('en-PK')

  // Financial calculations
  const actualNetCashFlow = typeof netCashFlow === 'number' ? netCashFlow : Number(saving || 0)
  const actualClosing = typeof closingBalance === 'number' ? closingBalance : Number(totalSaving || 0)
  const actualOverdrawn = typeof isOverdrawn === 'boolean' ? isOverdrawn : actualClosing < 0
  const isSurplus = actualNetCashFlow >= 0

  const safeOpening = Number(openingBalance || 0)
  const openingStr = (safeOpening < 0 ? '-' : '') + fmt(Math.abs(safeOpening))

  // Monthly collection goal calculation
  const targetGoal = Number(targetCollection || settings?.defaultMonthlyCollection || 300000)
  const collectionPct = targetGoal > 0 ? Math.min(100, Math.round((Number(monthlyCollection || 0) / targetGoal) * 100)) : 0
  const simplifiedCurrency = isUrdu ? 'روپے' : 'Rs.'

  // Bilingual 1-Tap Voice Readout copy
  const collectedAbs = Math.round(Math.abs(Number(monthlyCollection || 0)))
  const spentAbs = Math.round(Math.abs(Number(totalExpense || 0)))
  const netAbs = Math.round(Math.abs(actualNetCashFlow))

  const speechTextUr = isNoData
    ? 'اس مہینے کا مالیاتی ریکارڈ ابھی دستیاب نہیں ہے۔'
    : isSurplus
    ? `اس مہینے کل جمع شدہ رقم ${fmt(collectedAbs)} روپے ہے، کل خرچ ${fmt(spentAbs)} روپے ہوا، اور بقایا رقم ${fmt(netAbs)} روپے ہے۔`
    : `اس مہینے کل جمع شدہ رقم ${fmt(collectedAbs)} روپے ہے، کل خرچ ${fmt(spentAbs)} روپے ہوا، اور ${fmt(netAbs)} روپے کی کمی ہے۔`

  const speechTextEn = isNoData
    ? 'Financial records for this month are not yet available.'
    : `This month, total money collected is ${fmt(collectedAbs)} rupees, total money spent is ${fmt(spentAbs)} rupees, and ${
        isSurplus ? `money left is ${fmt(netAbs)}` : `shortfall is ${fmt(netAbs)}`
      } rupees.`

  // ================= 5-CARD FINANCIAL SUMMARY SEQUENCE =================
  // 1. Opening Balance
  // 2. Monthly Collection
  // 3. Total Expense
  // 4. Net Deficit / Net Surplus
  // 5. Closing Reserve Fund (Overdrawn) / Closing Balance
  const cards = [
    {
      id: 'opening',
      label: t?.openingBalance || 'Opening Balance',
      value: openingStr,
      note: isNoData ? '0%' : (isUrdu ? 'گزشتہ اختتامی' : 'Previous closing'),
      icon: 'account_balance',
      iconColor: 'text-slate-400 dark:text-slate-500',
      noteIcon: 'trending_flat',
      noteColor: 'text-slate-500 dark:text-slate-400',
      valueColor: 'text-slate-900 dark:text-slate-100',
      accentBorder: 'border-slate-300 dark:border-slate-700',
      badgeBg: 'bg-slate-700 text-white',
      gradient: 'from-slate-500/10 via-slate-50/40 dark:via-slate-950/20 to-white dark:to-slate-900',
      cardClass: 'bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 shadow-sm'
    },
    {
      id: 'collection',
      label: t?.monthlyCollection || 'Monthly Collection',
      value: fmt(monthlyCollection),
      note: isNoData ? '0%' : (isUrdu ? 'رہائشیوں سے وصولی' : 'Resident collections'),
      icon: 'payments',
      iconColor: 'text-orange-500',
      noteIcon: 'receipt_long',
      noteColor: 'text-slate-500 dark:text-slate-400',
      valueColor: 'text-slate-900 dark:text-slate-100',
      accentBorder: 'border-orange-500',
      badgeBg: 'bg-orange-500 text-white',
      gradient: 'from-orange-500/10 via-orange-50/40 dark:via-orange-950/20 to-white dark:to-slate-900',
      cardClass: 'bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 border-l-4 border-l-orange-500 shadow-sm'
    },
    {
      id: 'expense',
      label: t?.totalExpense || 'Total Expense',
      value: fmt(totalExpense),
      note: isNoData ? '0%' : (isUrdu ? 'کل آپریشنل اخراجات' : 'Total operational spend'),
      icon: 'shopping_cart',
      iconColor: 'text-emerald-600 dark:text-emerald-400',
      noteIcon: 'receipt',
      noteColor: 'text-emerald-700 dark:text-emerald-400 font-semibold',
      valueColor: 'text-slate-900 dark:text-slate-100',
      accentBorder: 'border-emerald-600',
      badgeBg: 'bg-emerald-600 text-white',
      gradient: 'from-emerald-500/10 via-emerald-50/40 dark:via-emerald-950/20 to-white dark:to-slate-900',
      cardClass: 'bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 border-l-4 border-l-emerald-600 shadow-sm'
    },
    {
      id: 'cashflow',
      label: isSurplus ? (t?.netSurplus || 'Net Surplus') : (t?.netDeficit || 'Net Deficit'),
      value: fmt(Math.abs(actualNetCashFlow)),
      note: isNoData ? '0%' : (isSurplus 
        ? (isUrdu ? 'بچت (+ مثبت کیش فلو)' : 'Surplus (+ Cash Flow)') 
        : (isUrdu ? 'خسارہ (- منفی کیش فلو)' : 'Deficit (- Net Outflow)')),
      icon: isSurplus ? 'trending_up' : 'trending_down',
      iconColor: isSurplus ? 'text-emerald-500' : 'text-rose-500',
      noteIcon: isSurplus ? 'check_circle' : 'warning',
      noteColor: isSurplus ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      valueColor: isSurplus ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      accentBorder: isSurplus ? 'border-teal-500' : 'border-rose-500',
      badgeBg: isSurplus ? 'bg-teal-600 text-white' : 'bg-rose-600 text-white',
      gradient: isSurplus 
        ? 'from-teal-500/10 via-teal-50/40 dark:via-teal-950/20 to-white dark:to-slate-900' 
        : 'from-rose-500/15 via-rose-50/60 dark:via-rose-950/30 to-white dark:to-slate-900',
      cardClass: isSurplus 
        ? 'bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 border-l-4 border-l-emerald-500 shadow-sm' 
        : '!bg-rose-50/70 dark:!bg-rose-950/20 !border-rose-200/90 dark:!border-rose-900/50 border-l-4 !border-l-rose-500 shadow-sm'
    },
    {
      id: 'closing',
      label: !actualOverdrawn 
        ? (t?.closingBalance || 'Closing Reserve Fund') 
        : (isUrdu ? `${t?.closingBalance || 'اختتامی ریزرو فنڈ'}\n(${t?.overdrawn || 'خسارہ'})` : 'Closing Reserve Fund (Overdrawn)'),
      value: fmt(Math.abs(actualClosing)),
      note: isNoData ? '0%' : (!actualOverdrawn 
        ? (isUrdu ? 'جمع شدہ محفوظ فنڈ' : 'Accumulated Reserve') 
        : (isUrdu ? 'خسارہ / بقایا جات' : 'Overdrawn / Deficit')),
      icon: 'account_balance_wallet',
      iconColor: !actualOverdrawn ? 'text-emerald-500' : 'text-rose-500',
      noteIcon: !actualOverdrawn ? 'stars' : 'warning',
      noteColor: !actualOverdrawn ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
      valueColor: !actualOverdrawn ? 'text-slate-900 dark:text-slate-100' : 'text-rose-600 dark:text-rose-400',
      accentBorder: !actualOverdrawn ? 'border-emerald-500' : 'border-rose-500',
      badgeBg: !actualOverdrawn ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white',
      gradient: !actualOverdrawn 
        ? 'from-emerald-500/10 via-emerald-50/40 dark:via-emerald-950/20 to-white dark:to-slate-900' 
        : 'from-rose-500/15 via-rose-50/60 dark:via-rose-950/30 to-white dark:to-slate-900',
      cardClass: !actualOverdrawn 
        ? 'bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 border-l-4 border-l-emerald-500 shadow-sm' 
        : '!bg-rose-50/70 dark:!bg-rose-950/20 !border-rose-200/90 dark:!border-rose-900/50 border-l-4 !border-l-rose-600 shadow-sm'
    }
  ]

  // Play crowd reaction based on card financial condition
  const triggerCardReaction = (card) => {
    let cardIsSurplus = isSurplus
    if (card.id === 'closing') {
      cardIsSurplus = !actualOverdrawn
    } else if (card.id === 'cashflow') {
      cardIsSurplus = isSurplus
    } else if (card.id === 'expense') {
      cardIsSurplus = !actualOverdrawn
    } else if (card.id === 'collection') {
      cardIsSurplus = true
    }

    if (cardIsSurplus) {
      soundEffects.playSurplusReaction(isUrdu)
    } else {
      soundEffects.playDeficitReaction(isUrdu)
    }
  }

  const toggleSound = () => {
    const next = soundEffects.toggleMute()
    setIsMuted(next)
    if (!next) {
      triggerCardReaction(cards[activeCardIndex])
    }
  }

  // ================= GUARANTEED ADVANCE DISPATCHER =================
  const advanceToNextCard = (e) => {
    if (e) {
      if (typeof e.stopPropagation === 'function') e.stopPropagation()
      if (typeof e.preventDefault === 'function') e.preventDefault()
    }

    const now = Date.now()
    if (now - lastAdvanceRef.current < 250) return
    lastAdvanceRef.current = now

    setShowRipple(true)
    setTimeout(() => setShowRipple(false), 400)
    
    // Tactile contact pop
    soundEffects.playBounce()

    setActiveCardIndex((prev) => {
      const nextIdx = (prev + 1) % cards.length
      triggerCardReaction(cards[nextIdx])
      return nextIdx
    })
  }

  // Auto-play loop
  useEffect(() => {
    let interval = null
    if (isAutoPlay && is3DDeckView) {
      interval = setInterval(() => {
        advanceToNextCard()
      }, 3500)
    }
    return () => {
      if (interval) clearInterval(interval)
    }
  }, [isAutoPlay, is3DDeckView]) // eslint-disable-line react-hooks/exhaustive-deps

  const handlePanEnd = (e, info) => {
    if (Math.abs(info.offset.x) > 40 || Math.abs(info.offset.y) > 40) {
      advanceToNextCard()
    }
  }

  const handleCardClick = (idx) => {
    if (idx === activeCardIndex) {
      advanceToNextCard()
    } else {
      setActiveCardIndex(idx)
      triggerCardReaction(cards[idx])
    }
  }

  if (mode === 'simplified') {
    return (
      <div className="w-full my-2 space-y-4">
        {/* Clean Simplified Header + 1-Tap Voice Readout */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-full bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.6)]" />
            <h2 className={`text-sm sm:text-base font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 ${isUrdu ? 'font-urdu normal-case tracking-normal text-base sm:text-lg' : ''}`}>
              {isUrdu ? 'اس ماہ کا آسان حساب' : 'Monthly Summary at a Glance'}
            </h2>
          </div>

          <VoiceReadoutButton textEn={speechTextEn} textUr={speechTextUr} />
        </div>

        {/* 3 Large High-Contrast Visual Cards (Zero Jargon) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {/* 1. Money Collected */}
          <div className="glass-card rounded-3xl p-5 sm:p-6 border-2 border-emerald-400/50 dark:border-emerald-500/35 bg-gradient-to-br from-emerald-50/90 via-white/85 to-emerald-100/50 dark:from-emerald-950/45 dark:via-slate-900/80 dark:to-slate-950/90 flex flex-col justify-between gap-4 shadow-lg shadow-emerald-600/10">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <span className="text-sm sm:text-base font-black text-emerald-950 dark:text-emerald-100 block leading-snug">
                  {isUrdu ? 'کل جمع شدہ رقم' : 'Money Collected'}
                </span>
                <span className="text-xs font-bold text-emerald-700/85 dark:text-emerald-300/85 block font-urdu">
                  {isUrdu ? 'Money Collected' : 'کل جمع شدہ رقم'}
                </span>
              </div>
              <div className="size-13 sm:size-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/30 shrink-0">
                <Wallet size={28} strokeWidth={2.2} />
              </div>
            </div>

            <div className="space-y-2.5">
              <div
                dir="ltr"
                style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                className="text-3xl sm:text-4xl font-black text-emerald-900 dark:text-emerald-200 tracking-tight font-numeric tabular-nums whitespace-nowrap"
              >
                <span className="text-lg sm:text-xl font-extrabold opacity-80 mr-1.5">{simplifiedCurrency}</span>
                <span>{fmt(monthlyCollection)}</span>
              </div>

              {/* Simple Visual Collection Bar */}
              <div className="space-y-1">
                <div className="h-3 w-full rounded-full bg-emerald-200/70 dark:bg-emerald-950/70 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-700"
                    style={{ width: `${collectionPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                  <span className={isUrdu ? 'font-urdu' : ''}>
                    {isUrdu ? 'رہائشیوں کی ادائیگی' : 'Resident Payments'}
                  </span>
                  <span className="font-mono font-black">{collectionPct}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Money Spent */}
          <div className="glass-card rounded-3xl p-5 sm:p-6 border-2 border-amber-400/55 dark:border-amber-500/35 bg-gradient-to-br from-amber-50/90 via-white/85 to-orange-100/50 dark:from-amber-950/40 dark:via-slate-900/80 dark:to-slate-950/90 flex flex-col justify-between gap-4 shadow-lg shadow-amber-600/10">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <span className="text-sm sm:text-base font-black text-amber-950 dark:text-amber-100 block leading-snug">
                  {isUrdu ? 'کل خرچ شدہ رقم' : 'Money Spent'}
                </span>
                <span className="text-xs font-bold text-amber-800/85 dark:text-amber-300/85 block font-urdu">
                  {isUrdu ? 'Money Spent' : 'کل خرچ شدہ رقم'}
                </span>
              </div>
              <div className="size-13 sm:size-14 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-lg shadow-amber-500/30 shrink-0">
                <Receipt size={28} strokeWidth={2.2} />
              </div>
            </div>

            <div className="space-y-2">
              <div
                dir="ltr"
                style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                className="text-3xl sm:text-4xl font-black text-amber-900 dark:text-amber-200 tracking-tight font-numeric tabular-nums whitespace-nowrap"
              >
                <span className="text-lg sm:text-xl font-extrabold opacity-80 mr-1.5">{simplifiedCurrency}</span>
                <span>{fmt(totalExpense)}</span>
              </div>

              <p className={`text-xs font-bold text-amber-800/85 dark:text-amber-300/90 ${isUrdu ? 'font-urdu' : ''}`}>
                {isUrdu ? 'تمام بل، تنخواہیں اور مرمت کے اخراجات' : 'All guards, cleaning, bills & repairs'}
              </p>
            </div>
          </div>

          {/* 3. Money Left / Shortfall */}
          <div
            className={`glass-card rounded-3xl p-5 sm:p-6 border-2 flex flex-col justify-between gap-4 shadow-lg ${
              isSurplus
                ? 'border-blue-400/55 dark:border-blue-500/35 bg-gradient-to-br from-blue-50/90 via-white/85 to-sky-100/50 dark:from-blue-950/45 dark:via-slate-900/80 dark:to-slate-950/90 shadow-blue-600/10'
                : 'border-rose-400/60 dark:border-rose-500/40 bg-gradient-to-br from-rose-50/90 via-white/85 to-red-100/50 dark:from-rose-950/45 dark:via-slate-900/80 dark:to-slate-950/90 shadow-rose-600/10'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <span
                  className={`text-sm sm:text-base font-black block leading-snug ${
                    isSurplus ? 'text-blue-950 dark:text-blue-100' : 'text-rose-950 dark:text-rose-100'
                  }`}
                >
                  {isSurplus
                    ? isUrdu
                      ? 'بقایا رقم'
                      : 'Money Left'
                    : isUrdu
                    ? 'اس ماہ کی کمی'
                    : 'Shortfall'}
                </span>
                <span
                  className={`text-xs font-bold block font-urdu ${
                    isSurplus ? 'text-blue-700/85 dark:text-blue-300/85' : 'text-rose-700/85 dark:text-rose-300/85'
                  }`}
                >
                  {isSurplus
                    ? isUrdu
                      ? 'Money Left'
                      : 'بقایا رقم'
                    : isUrdu
                    ? 'Shortfall'
                    : 'اس ماہ کی کمی'}
                </span>
              </div>

              <div
                className={`size-13 sm:size-14 rounded-2xl text-white flex items-center justify-center shadow-lg shrink-0 ${
                  isSurplus ? 'bg-blue-600 shadow-blue-600/30' : 'bg-rose-600 shadow-rose-600/30'
                }`}
              >
                {isSurplus ? (
                  <CheckCircle2 size={28} strokeWidth={2.2} />
                ) : (
                  <AlertTriangle size={28} strokeWidth={2.2} />
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <div
                dir="ltr"
                style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                className={`text-3xl sm:text-4xl font-black tracking-tight font-numeric tabular-nums whitespace-nowrap ${
                  isSurplus ? 'text-blue-900 dark:text-blue-200' : 'text-rose-800 dark:text-rose-200'
                }`}
              >
                <span className="text-lg sm:text-xl font-extrabold opacity-80 mr-1.5">{simplifiedCurrency}</span>
                <span>{fmt(Math.abs(actualNetCashFlow))}</span>
              </div>

              <div>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black border ${
                    isSurplus
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35'
                      : 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border-rose-500/35'
                  }`}
                >
                  <span>{isSurplus ? '✓ Surplus / بچت' : '! Shortfall / کمی'}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full my-4">
      {/* View Header & Segmented Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isUrdu ? 'مالیاتی جائزہ (خلاصہ)' : 'FINANCIAL SUMMARY'}
          </span>
          {is3DDeckView && (
            <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center gap-1 border border-emerald-200 dark:border-emerald-800/60">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>INTERACTIVE 3D</span>
            </span>
          )}
          <VoiceReadoutButton compact textEn={speechTextEn} textUr={speechTextUr} />
        </div>

        {/* View Switcher, Audio Toggle & Auto-Bounce Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Sound FX Toggle Pill with Actual Crowd Reactions */}
          <button
            type="button"
            onClick={toggleSound}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition border ${
              !isMuted
                ? isSurplus
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300 shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
            }`}
            title={isMuted ? 'Unmute Crowd Reactions' : 'Mute Crowd Reactions'}
          >
            <span>{!isMuted ? (isSurplus ? '👏' : '🚀') : '🔇'}</span>
            <span>
              {!isMuted
                ? isSurplus
                  ? (isUrdu ? 'شاندار! 👏' : 'Outstanding! 👏')
                  : (isUrdu ? 'بہتری کی طرف! 🚀' : "Let's Do Better! 🚀")
                : (isUrdu ? 'آواز بند' : 'Muted')}
            </span>
          </button>

          {/* Auto Bounce Button */}
          {is3DDeckView && (
            <button
              type="button"
              onClick={() => setIsAutoPlay(!isAutoPlay)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition border ${
                isAutoPlay
                  ? 'bg-emerald-500 text-white border-emerald-600 shadow-sm animate-pulse'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>{isAutoPlay ? '⏸ Pause' : '▶ Auto'}</span>
            </button>
          )}

          {/* Dual Segmented View Pill */}
          <div className="inline-flex items-center p-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs">
            <button
              type="button"
              onClick={() => {
                setIs3DDeckView(false)
                setIsAutoPlay(false)
                if (typeof window !== 'undefined') localStorage.setItem('dashboard_cards_view', 'grid')
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs transition-all duration-200 ${
                !is3DDeckView
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
              }`}
            >
              <span>☷</span>
              <span>{isUrdu ? 'کلاسک گرڈ' : 'Classic View'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIs3DDeckView(true)
                if (typeof window !== 'undefined') localStorage.setItem('dashboard_cards_view', '3d')
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs transition-all duration-200 ${
                is3DDeckView
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium'
              }`}
            >
              <span>🎴</span>
              <span>{isUrdu ? 'تھری ڈی ڈیک' : '3D Deck'}</span>
            </button>
          </div>
        </div>
      </div>

      {is3DDeckView ? (
        /* ================= 3D REVOLVING DECK VIEW ================= */
        <div className="w-full">
          {/* Quick Category Selector Pills */}
          <div className="flex items-center gap-1.5 mb-2 overflow-x-auto pb-1 scrollbar-none">
            {cards.map((card, i) => (
              <button
                key={card.id}
                type="button"
                onClick={() => handleCardClick(i)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                  activeCardIndex === i
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm scale-105'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {i + 1}. {card.label.split(' ')[0]}
              </button>
            ))}
          </div>

          <div 
            style={{ perspective: 1200 }}
            className="relative w-full py-4 px-2 overflow-visible min-h-[400px] sm:min-h-[430px] flex items-center justify-center [touch-action:pan-y] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:16px_16px]"
          >
            {/* Isometric Angled Deck Container */}
            <Motion.div
              style={{
                transformStyle: 'preserve-3d',
                rotateX: 16,
                rotateZ: -3,
                rotateY: isRtl ? -8 : 8,
              }}
              className="relative w-full max-w-sm sm:max-w-md mx-auto h-[280px]"
            >
              {/* Cards Stack */}
              {cards.map((card, idx) => {
                const relIndex = (idx - activeCardIndex + cards.length) % cards.length
                const isSelected = relIndex === 0

                const offsetZ = isSelected ? 70 : -relIndex * 24
                const offsetY = isSelected ? -10 : relIndex * 42
                const scale = isSelected ? 1.02 : 1 - relIndex * 0.025
                const cardZIndex = 30 - relIndex

                return (
                  <Motion.div
                    key={card.id}
                    onTap={() => handleCardClick(idx)}
                    onPanEnd={handlePanEnd}
                    whileTap={{ scale: 0.985 }}
                    animate={{
                      z: shouldReduceMotion ? 0 : offsetZ,
                      y: shouldReduceMotion ? 0 : offsetY,
                      scale: shouldReduceMotion ? 1 : scale,
                    }}
                    transition={{
                      type: 'spring',
                      stiffness: 300,
                      damping: 26,
                      mass: 0.5,
                    }}
                    style={{
                      transformStyle: 'preserve-3d',
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      zIndex: cardZIndex,
                    }}
                    className="cursor-pointer select-none will-change-transform"
                  >
                    <div
                      className={`rounded-3xl border-2 ${card.accentBorder} bg-gradient-to-b ${card.gradient} p-5 shadow-xl backdrop-blur-md transition-shadow relative overflow-visible`}
                      style={{
                        boxShadow: isSelected
                          ? '0 25px 45px -12px rgba(15, 23, 42, 0.30)'
                          : '0 10px 20px -6px rgba(15, 23, 42, 0.12)',
                      }}
                    >
                      {/* Crisp Vector Typography Layer */}
                      <div 
                        style={{
                          transform: 'translateZ(1px)',
                          WebkitFontSmoothing: 'antialiased',
                          MozOsxFontSmoothing: 'grayscale',
                          textRendering: 'geometricPrecision'
                        }}
                      >
                        {/* Header */}
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {card.label}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${card.badgeBg}`}>
                              {idx + 1} / {cards.length}
                            </span>
                            <span className={`material-symbols-outlined text-sm ${card.iconColor}`}>
                              {card.icon}
                            </span>
                          </div>
                        </div>

                        {/* Amount with 3D Rolling Odometer & Collection Goal Ring */}
                        <div className="my-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <RollingOdometer
                            value={card.value}
                            prefix={displayCurrency}
                            className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${card.valueColor}`}
                          />
                          {card.id === 'collection' && (
                            <CollectionGoalRing
                              percent={collectionPct}
                              targetGoal={targetGoal}
                              isUrdu={isUrdu}
                            />
                          )}
                        </div>

                        {/* Footer with Active Badge & Bouncing Ball */}
                        <div className="mt-7 flex items-center justify-between pt-3 border-t border-slate-200/60 dark:border-slate-700/60 relative">
                          <span className={`text-xs font-semibold flex items-center gap-1 ${card.noteColor}`}>
                            <span className="material-symbols-outlined text-xs">{card.noteIcon}</span>
                            <span>{card.note}</span>
                          </span>

                          {/* ================= ACTIVE BUTTON WITH CONTINUOUS BOUNCING BALL ================= */}
                          {isSelected ? (
                            <div className="relative flex items-center z-20">
                              {/* Shockwave Ripple */}
                              {showRipple && (
                                <Motion.div
                                  initial={{ opacity: 0.9, scale: 0.4 }}
                                  animate={{ opacity: 0, scale: 2 }}
                                  transition={{ duration: 0.4, ease: 'easeOut' }}
                                  className={`pointer-events-none absolute -inset-2 rounded-full border-2 ${
                                    isSurplus ? 'border-emerald-400 bg-emerald-400/30' : 'border-rose-400 bg-rose-400/30'
                                  }`}
                                />
                              )}

                              {/* Clickable Badge Trigger */}
                              <Motion.button
                                type="button"
                                aria-label="Advance Card"
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.92 }}
                                onTap={advanceToNextCard}
                                onClick={advanceToNextCard}
                                className={`group relative flex items-center gap-2 pl-3 pr-2 py-1 rounded-full border shadow-sm transition-all cursor-pointer pointer-events-auto select-none ${
                                  isSurplus
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                    : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25'
                                }`}
                              >
                                <span className="text-xs font-extrabold flex items-center gap-1 pointer-events-none">
                                  <span className="text-[10px]">✦</span>
                                  <span>Active</span>
                                </span>

                                {/* Ball Housing */}
                                <div className="relative size-8 flex items-center justify-center cursor-pointer pointer-events-auto">
                                  {/* Tooltip: Tap Ball! 🔮 */}
                                  <span className="absolute -top-7 right-0 text-[10px] font-black font-mono px-2 py-0.5 rounded-full bg-slate-900 text-white shadow-md border border-slate-700/80 whitespace-nowrap animate-bounce pointer-events-none z-30">
                                    Tap Ball! 🔮
                                  </span>

                                  {/* Shadow */}
                                  {!shouldReduceMotion && (
                                    <Motion.span
                                      animate={{
                                        scale: [1, 0.45, 1],
                                        opacity: [0.65, 0.15, 0.65],
                                      }}
                                      transition={{
                                        duration: 0.85,
                                        repeat: Infinity,
                                        times: [0, 0.5, 1],
                                        ease: 'easeInOut',
                                      }}
                                      className={`absolute bottom-0 inset-x-1 h-1.5 rounded-full blur-[1px] pointer-events-none ${
                                        isSurplus ? 'bg-emerald-900/40' : 'bg-rose-900/40'
                                      }`}
                                    />
                                  )}

                                  {/* CONTINUOUS BOUNCING GLASS BALL */}
                                  <Motion.div
                                    animate={shouldReduceMotion ? {} : {
                                      y: [0, -18, 0],
                                      scaleX: [1.22, 0.9, 1.22],
                                      scaleY: [0.8, 1.14, 0.8],
                                    }}
                                    transition={{
                                      duration: 0.85,
                                      repeat: Infinity,
                                      times: [0, 0.5, 1],
                                      ease: ['easeOut', 'easeIn'],
                                    }}
                                    className={`relative size-7 rounded-full border border-white/90 shadow-md backdrop-blur-md flex items-center justify-center cursor-pointer pointer-events-auto ${
                                      isSurplus
                                        ? 'bg-gradient-to-tr from-white/40 via-emerald-200/70 to-white/95'
                                        : 'bg-gradient-to-tr from-white/40 via-rose-200/70 to-white/95'
                                    }`}
                                    style={{
                                      boxShadow: isSurplus
                                        ? '0 6px 16px -2px rgba(16, 185, 129, 0.55), inset 0 2px 4px rgba(255,255,255,0.95)'
                                        : '0 6px 16px -2px rgba(244, 63, 94, 0.55), inset 0 2px 4px rgba(255,255,255,0.95)',
                                    }}
                                  >
                                    <span className="absolute top-0.5 left-1 h-1.5 w-2.5 rounded-full bg-white/90 blur-[0.5px] transform -rotate-25 pointer-events-none" />
                                    <span className={`absolute bottom-0.5 right-1 size-1 rounded-full blur-[0.5px] pointer-events-none ${isSurplus ? 'bg-emerald-400/80' : 'bg-rose-400/80'}`} />
                                  </Motion.div>
                                </div>
                              </Motion.button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-medium">
                              {isUrdu ? 'چھو کر دیکھیں' : 'Tap to lift'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </Motion.div>
                )
              })}
            </Motion.div>
          </div>
        </div>
      ) : (
        /* ================= 100% CRISP 2D CLASSIC GRID ================= */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {cards.map((card) => (
            <div
              key={card.id}
              className={`p-4 xl:p-5 rounded-2xl shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between min-w-0 overflow-hidden ${card.cardClass}`}
              style={{
                transform: 'none',
                WebkitFontSmoothing: 'antialiased',
                MozOsxFontSmoothing: 'grayscale',
                textRendering: 'optimizeLegibility',
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-slate-600 dark:text-slate-300 text-sm font-medium leading-tight whitespace-pre-line">
                  {card.label}
                </span>
                <span className={`material-symbols-outlined text-xl shrink-0 ${card.iconColor}`}>
                  {card.icon}
                </span>
              </div>

              <div className="my-1 flex flex-wrap items-center justify-between gap-2 min-w-0">
                <RollingOdometer
                  value={card.value}
                  prefix={displayCurrency}
                  className={`text-xl xl:text-[22px] 2xl:text-2xl font-bold tracking-tight select-all ${card.valueColor}`}
                />
                {card.id === 'collection' && (
                  <CollectionGoalRing
                    percent={collectionPct}
                    targetGoal={targetGoal}
                    isUrdu={isUrdu}
                  />
                )}
              </div>

              <div className={`mt-2 text-xs font-semibold flex items-center gap-1 ${card.noteColor}`}>
                <span className="material-symbols-outlined text-xs shrink-0">{card.noteIcon}</span>
                <span>{card.note}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default SummaryCards