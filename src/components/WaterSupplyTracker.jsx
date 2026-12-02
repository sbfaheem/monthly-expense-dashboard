import { useState, useEffect } from 'react'
import { Droplet, Clock, Calendar, Sparkles, TrendingUp, Share2, Check, Timer } from 'lucide-react'
import { predictNextWaterSupply } from '../utils/waterPrediction'
import { useLanguage } from '../context/LanguageContext'
import { translateMonth, translateWaterStatus, formatDateTimeLocalized } from '../utils/translations'
import VoiceReadoutButton from './VoiceReadoutButton'

export default function WaterSupplyTracker({
  entries = [],
  allWaterSupply = [],
  isAdmin = false,
  simplified = false,
}) {
  const [copied, setCopied] = useState(false)
  const { lang, t } = useLanguage()
  const isUrdu = lang === 'ur'

  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10000)
    return () => clearInterval(id)
  }, [])

  // Calculate durations for each entry
  const processedEntries = (entries || []).map((entry, idx) => {
    const dStart = entry.start ? new Date(entry.start) : null
    const dEnd = entry.end ? new Date(entry.end) : null
    let duration = null

    if (dStart && dEnd && dEnd >= dStart) {
      const diffMs = dEnd - dStart
      const days = Math.floor(diffMs / (1000 * 60 * 60 * 24))
      const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))
      const totalHours = Math.floor(diffMs / (1000 * 60 * 60))
      const totalHoursDecimal = (diffMs / (1000 * 60 * 60)).toFixed(2)
      duration = { days, hours, minutes, totalHours, totalHoursDecimal }
    }

    return {
      ...entry,
      dStart,
      dEnd,
      duration,
      label: `Supply ${idx + 1}`,
    }
  })

  // Run the predictive model
  const predictionData = predictNextWaterSupply(allWaterSupply)

  // Check if water is active right now from either active entries or prediction model
  const hasLiveEntryActive = processedEntries.some((e) => {
    if (!e.dStart || isNaN(e.dStart.getTime())) return false
    const nowMs = now.getTime()
    if (!e.dEnd || isNaN(e.dEnd.getTime())) return nowMs >= e.dStart.getTime()
    return nowMs >= e.dStart.getTime() && nowMs <= e.dEnd.getTime()
  })
  const isWaterActiveNow = Boolean(hasLiveEntryActive || predictionData.prediction?.isCurrentlyActive)

  const nextExpectedEn = predictionData.prediction?.predictedDateFormatted || predictionData.prediction?.windowFormatted || ''
  const nextExpectedUr = nextExpectedEn ? translateMonth(nextExpectedEn, 'ur') : ''

  const waterSpeechEn = isWaterActiveNow
    ? 'Water supply update. Water supply is active right now.'
    : nextExpectedEn
    ? `Water supply update. Water is currently off. Next water supply is expected around ${nextExpectedEn}.`
    : 'Water supply update. Water is currently off. Check the water supply schedule for upcoming arrival times.'

  const waterSpeechUr = isWaterActiveNow
    ? 'پانی کی فراہمی کی اطلاع۔ اس وقت پانی آ رہا ہے۔'
    : nextExpectedUr
    ? `پانی کی فراہمی کی اطلاع۔ اس وقت پانی بند ہے۔ اگلا پانی تقریباً ${nextExpectedUr} کو متوقع ہے۔`
    : 'پانی کی فراہمی کی اطلاع۔ اس وقت پانی بند ہے۔ آئندہ پانی آنے کا وقت شیڈول میں دیکھیں۔'

  const handleShareToWhatsApp = () => {
    if (!isAdmin || !predictionData.hasEnoughData) return
    const p = predictionData.prediction
    const last = predictionData.lastSupply

    const msg = [
      `💧 *WATER SUPPLY FORECAST & UPDATE*`,
      `📍 *Sector 7D/1 Residents*`,
      ``,
      `✅ *Last Known Supply:* ${last.formattedStart} to ${last.formattedEnd}`,
      `🔮 *Next Predicted Arrival:* *${p.windowFormatted}*`,
      `🎯 *Most Probable Start:* ${p.predictedDateFormatted}`,
      `⏳ *Expected Duration:* ${p.avgDurationText}`,
      `🔄 *Supply Cadence:* Every ~${p.avgIntervalDays} days`,
      `⭐ *Reliability Score:* ${p.reliabilityScore}% (based on ${predictionData.totalTrackedSupplies} tracked cycles)`,
      ``,
      `🌐 *Live Expense & Supply Dashboard:*`,
      `https://monthly-expense-dashboard.vercel.app/view`,
    ].join('\n')

    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`
    window.open(whatsappUrl, '_blank')

    setCopied(true)
    setTimeout(() => setCopied(false), 2500)
  }

  return (
    <div className="space-y-6 mt-4">
      {/* ─── Section Header with 1-Tap Voice Readout ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2.5">
          <span className="size-9 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 flex items-center justify-center shrink-0">
            <Droplet size={19} />
          </span>
          <div>
            <h2 className={`text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 leading-tight ${isUrdu ? 'font-urdu' : ''}`}>
              {isUrdu ? 'پانی کی فراہمی کی صورتحال' : 'Water Supply Status'}
            </h2>
            <p className={`text-xs text-slate-500 dark:text-slate-400 font-semibold ${isUrdu ? 'font-urdu' : ''}`}>
              {isUrdu ? 'پانی آنے کا وقت اور سپلائی شیڈول' : 'Live water availability & supply schedule'}
            </p>
          </div>
        </div>

        <VoiceReadoutButton textEn={waterSpeechEn} textUr={waterSpeechUr} />
      </div>

      {simplified ? (
        /* ─── SIMPLIFIED TRAFFIC-LIGHT STATUS BANNER ─── */
        <div
          className={`glass-card rounded-3xl p-5 sm:p-6 border-2 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            isWaterActiveNow
              ? 'border-emerald-400/70 bg-gradient-to-r from-emerald-50/95 via-teal-50/80 to-white/85 dark:from-emerald-950/60 dark:via-slate-900/85 dark:to-slate-950/90 shadow-emerald-600/10'
              : 'border-amber-400/70 bg-gradient-to-r from-amber-50/95 via-yellow-50/80 to-white/85 dark:from-amber-950/45 dark:via-slate-900/85 dark:to-slate-950/90 shadow-amber-500/10'
          }`}
        >
          <div className="flex items-center gap-4 min-w-0">
            <div
              className={`size-14 rounded-2xl flex items-center justify-center shrink-0 shadow-md text-2xl ${
                isWaterActiveNow
                  ? 'bg-emerald-600 text-white shadow-emerald-600/30 animate-pulse'
                  : 'bg-amber-500 text-white shadow-amber-500/30'
              }`}
            >
              {isWaterActiveNow ? '🟢' : '🟡'}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-base sm:text-xl font-black tracking-tight ${
                    isWaterActiveNow
                      ? 'text-emerald-950 dark:text-emerald-100'
                      : 'text-amber-950 dark:text-amber-100'
                  }`}
                >
                  {isWaterActiveNow
                    ? isUrdu
                      ? 'پانی آ رہا ہے'
                      : 'Water Supply Active Now'
                    : isUrdu
                    ? `اگلا پانی متوقع: ${nextExpectedUr || 'جلد متوقع'}`
                    : `Next Water Expected: ${nextExpectedEn || 'Soon'}`}
                </span>
              </div>

              <p className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 font-urdu">
                {isWaterActiveNow
                  ? isUrdu
                    ? 'Water Supply Active Now • سپلائی جاری ہے'
                    : 'پانی آ رہا ہے • Supply currently running'
                  : isUrdu
                  ? `Next Water Expected: ${nextExpectedEn || 'Upcoming'}`
                  : `اگلا پانی متوقع: ${nextExpectedUr || 'جلد متوقع'}`}
              </p>
            </div>
          </div>

          {predictionData.lastSupply && (
            <div className="px-4 py-2.5 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10 shrink-0">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                {isUrdu ? 'آخری سپلائی' : 'Last Recorded Supply'}
              </span>
              <span className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 block mt-0.5">
                {formatDateTimeLocalized(predictionData.lastSupply.start, lang)}
              </span>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* ─── 1. Current / Selected Month Recorded Supplies (Detailed) ─── */}
          {processedEntries.length > 0 && (
            <div className="glass-card bg-blue-50/80 dark:bg-blue-900/15 p-6 rounded-2xl border border-blue-200 dark:border-blue-800 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <h3 className="text-xl font-bold text-blue-800 dark:text-blue-300 flex items-center gap-2">
                  <Droplet className="text-blue-500" /> {t.waterSupplyTracker}
                </h3>
                <span className="text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-extrabold px-3 py-1 rounded-full uppercase tracking-wider w-fit">
                  {processedEntries.length} {processedEntries.length === 1 ? t.periodRecorded : t.periodsRecorded}
                </span>
              </div>

              <div className="space-y-4">
                {processedEntries.map((entry, index) => (
                  <div key={entry.id || index} className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-slate-100 dark:border-slate-700">
                    <div>
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 mb-1">
                        <Calendar size={15} />
                        <span className="text-[11px] font-extrabold uppercase tracking-wider">
                          {t.startDateAndTime} ({isUrdu ? `سپلائی ${index + 1}` : entry.label})
                        </span>
                      </div>
                      <p className="font-extrabold text-base md:text-lg text-slate-900 dark:text-white">
                        {formatDateTimeLocalized(entry.start, lang)}
                      </p>
                    </div>
                    <div>
                      <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 mb-1">
                        <Calendar size={15} />
                        <span className="text-[11px] font-extrabold uppercase tracking-wider">
                          {t.endDateAndTime} ({isUrdu ? `سپلائی ${index + 1}` : entry.label})
                        </span>
                      </div>
                      <p className="font-extrabold text-base md:text-lg text-slate-900 dark:text-white">
                        {formatDateTimeLocalized(entry.end, lang)}
                      </p>
                    </div>
                    <div className="bg-blue-50/50 dark:bg-blue-900/10 px-3 py-2.5 rounded-lg border border-blue-100/50 dark:border-blue-900/30">
                      <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 mb-0.5">
                        <Clock size={15} />
                        <span className="text-[11px] font-extrabold uppercase tracking-wider">{t.supplyDuration}</span>
                      </div>
                      {entry.duration ? (
                        <>
                          <p className="font-extrabold text-blue-950 dark:text-blue-200 text-sm md:text-base">
                            {isUrdu
                              ? `${entry.duration.days} دن، ${entry.duration.hours} گھنٹے، ${entry.duration.minutes} منٹ`
                              : `${entry.duration.days} Days, ${entry.duration.hours} Hours, ${entry.duration.minutes} Minutes`}
                          </p>
                          <p className="text-xs text-blue-700 dark:text-blue-400 font-bold mt-0.5">
                            {isUrdu
                              ? `${entry.duration.totalHours} گھنٹے ${entry.duration.minutes} منٹ (یا ${entry.duration.totalHoursDecimal} گھنٹے)`
                              : `${entry.duration.totalHours} hours ${entry.duration.minutes} minutes (or ${entry.duration.totalHoursDecimal} hours)`}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm font-bold text-slate-400">{t.supplyPending}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ─── 2. Predictive Forecasting Engine Widget (Detailed) ─── */}
          {predictionData.hasEnoughData && (
            <div className="relative overflow-hidden bg-gradient-to-br from-indigo-900 via-slate-900 to-slate-950 text-white p-6 md:p-8 rounded-2xl shadow-lg border border-indigo-500/20">
              <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute bottom-0 left-0 -ml-16 -mb-16 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

              <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5 mb-6">
                <div className="flex items-center gap-3">
                  <div className="size-11 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-500 flex items-center justify-center shadow-md shadow-indigo-500/30 flex-shrink-0">
                    <Sparkles size={22} className="text-white" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-lg md:text-xl font-extrabold text-white tracking-tight">
                        {t.nextWaterForecast}
                      </h3>
                      <span className="text-[11px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 px-2.5 py-0.5 rounded-full">
                        {t.predictiveModel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {isUrdu
                        ? `گزشتہ 4–5 ماہ کے دوران ریکارڈ شدہ ${predictionData.totalTrackedSupplies} سپلائی ادوار پر مبنی۔`
                        : `Trained on ${predictionData.totalTrackedSupplies} recorded supply periods across the last 4–5 months.`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className={`text-xs font-bold px-3 py-1.5 rounded-full ${predictionData.prediction?.statusBadge?.color || 'bg-blue-100 text-blue-800'}`}>
                    {translateWaterStatus(predictionData.prediction?.statusBadge?.label, lang)}
                  </span>
                  {isAdmin && (
                    <button
                      onClick={handleShareToWhatsApp}
                      className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition-all shadow-sm shadow-emerald-900/40 active:scale-95 cursor-pointer"
                      title="Broadcast this prediction to community WhatsApp groups"
                    >
                      {copied ? <Check size={14} /> : <Share2 size={14} />}
                      <span>{copied ? t.openingWhatsApp : t.shareToWhatsApp}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Metric Cards Grid */}
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white/5 border border-white/10 rounded-xl p-4 backdrop-blur-sm">
                  <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold uppercase tracking-wider mb-2">
                    <Calendar size={14} />
                    <span>{t.expectedWindow}</span>
                  </div>
                  <p className="text-xl md:text-2xl font-black text-white tracking-tight">
                    {translateMonth(predictionData.prediction?.windowFormatted, lang)}
                  </p>
                  <p className="text-xs text-slate-300 mt-1 font-medium">
                    {t.mostLikely} <span className="text-indigo-200 font-bold">{translateMonth(predictionData.prediction?.predictedDateFormatted, lang)}</span>
                  </p>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-xl p-4 backdrop-blur-sm">
                  <div className="flex items-center gap-2 text-blue-300 text-xs font-bold uppercase tracking-wider mb-2">
                    <Timer size={14} />
                    <span>{t.forecastedDuration}</span>
                  </div>
                  <p className="text-xl md:text-2xl font-black text-white tracking-tight">
                    {isUrdu
                      ? (predictionData.prediction?.avgDurationText || '')
                          .replace(/(\d+)d/g, '$1 دن')
                          .replace(/(\d+)h/g, '$1 گھنٹے')
                          .replace(/hours/g, 'گھنٹے')
                          .replace(/hour/g, 'گھنٹہ')
                      : (predictionData.prediction?.avgDurationText || '')}
                  </p>
                  <p className="text-xs text-slate-300 mt-1 font-medium">
                    {t.typicalRange} <span className="text-blue-200 font-bold">{isUrdu ? '55 – 65 گھنٹے' : '55 – 65 hours'}</span>
                  </p>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-xl p-4 backdrop-blur-sm">
                  <div className="flex items-center gap-2 text-teal-300 text-xs font-bold uppercase tracking-wider mb-2">
                    <TrendingUp size={14} />
                    <span>{t.supplyCadence}</span>
                  </div>
                  <p className="text-xl md:text-2xl font-black text-white tracking-tight">
                    {isUrdu ? `ہر ~${predictionData.prediction?.avgIntervalDays || 0} دن بعد` : `Every ~${predictionData.prediction?.avgIntervalDays || 0} Days`}
                  </p>
                  <p className="text-xs text-slate-300 mt-1 font-medium">
                    {t.recentLabel}{' '}
                    <span className="text-teal-200 font-bold">
                      {isUrdu
                        ? (predictionData.recentIntervalsInDays || []).slice(-3).map((n) => `${n} دن`).join('، ')
                        : `${(predictionData.recentIntervalsInDays || []).slice(-3).join('d, ')}d`}
                    </span>
                  </p>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-xl p-4 backdrop-blur-sm">
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider mb-2">
                    <Sparkles size={14} />
                    <span>{t.consistencyScore}</span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl md:text-2xl font-black text-white tracking-tight">
                      {predictionData.prediction?.reliabilityScore || 0}%
                    </span>
                    <span className="text-xs text-emerald-400 font-bold">{t.highRegularity}</span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 font-medium">
                    {t.lastRecordedLabel} {translateMonth(predictionData.lastSupply?.formattedStart?.split(',')?.[0] || '', lang)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
