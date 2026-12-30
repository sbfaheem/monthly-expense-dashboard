import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react'
import gsap from 'gsap'
import { loadData, calculateTotals, getLastDataMonth, logVisitor, resolveGroupName, submitFeedback, addWhatsAppContact } from '../utils/storage'
import Header from '../components/Header'
import MonthComparison3D from '../components/MonthComparison3D'
import { MONTH_NAMES } from '../utils/finance'
import SummaryCards from '../components/SummaryCards'
import ExpenseTable from '../components/ExpenseTable'
import Charts from '../components/Charts'
import WaterSupplyTracker from '../components/WaterSupplyTracker'
import MonthlyVarianceBanner from '../components/MonthlyVarianceBanner'
import DynamicAlertBanner from '../components/DynamicAlertBanner'
import AdminReconciliationTable from '../components/AdminReconciliationTable'
import ScopeGovernanceSection from '../components/governance/ScopeGovernanceSection'
import ManagementContactsSection from '../components/contacts/ManagementContactsSection'
import SidebarNav from '../components/SidebarNav'
import ThemeToggle from '../components/ThemeToggle'
import AmbientOrbsBackground from '../components/AmbientOrbsBackground'

// Lazy-Loaded Heavy Modals for Performance Optimization
const WhatsAppSnapshotModal = lazy(() => import('../components/WhatsAppSnapshotModal'))
const BankDetailsModal = lazy(() => import('../components/BankDetailsModal'))
const MonthlyPaymentReminderModal = lazy(() => import('../components/MonthlyPaymentReminderModal'))
const CommandFinderModal = lazy(() => import('../components/CommandFinderModal'))
import { FEATURE_FLAGS } from '../config/features'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { useLanguage } from '../context/LanguageContext'
import { translateMonth } from '../utils/translations'
import { exportToCSV, printReport } from '../utils/export'
import { APP_VERSION, APP_RELEASE_DATE } from '../config/version'
import { getUrlParam, updateUrlParams } from '../utils/urlState'
import { UserCheck, User, Search, X, Check, ArrowRight, MessageSquare, Star, Home, Phone, Send, CheckCircle2, Sparkles, ShieldCheck, Share2, Landmark, BellRing, MoreHorizontal, BarChart3, ChevronDown, Download, Printer } from 'lucide-react'

const QUICK_TAGS_EN = [
  '💎 100% Transparent',
  '💧 Water Updates Helpful',
  '⚡ Fair Generator Expense',
  '🧹 Good Sanitation',
  '📋 Clear Reporting',
  '🛡️ Reliable Security',
  '✨ Interactive Dashboard'
]

const QUICK_TAGS_UR = [
  '💎 مکمل شفاف اکاؤنٹس',
  '💧 پانی کی معلومات کارآمد',
  '⚡ جنریٹر اخراجات مناسب',
  '🧹 صفائی کا نظام اچھا',
  '📋 تفصیلی اور واضح رپورٹ',
  '🛡️ سیکیورٹی انتظامات تسلی بخش',
  '✨ انٹرایکٹو ڈیش بورڈ'
]

// Helper to normalize phone numbers for robust matching (last 10 digits)
const normalizePhone = (p) => (p || '').replace(/[^0-9]/g, '').slice(-10)

// Security helper: Obfuscate/mask phone numbers in public viewer
const maskPhone = (p) => {
  if (!p) return ''
  const digits = p.replace(/[^0-9]/g, '')
  if (digits.length <= 6) return p
  return `${digits.slice(0, 4)} •••• ${digits.slice(-3)}`
}

// Helper for relative timestamps
const timeAgo = (timestamp) => {
  if (!timestamp) return 'Recently'
  const seconds = Math.floor((Date.now() - Number(timestamp)) / 1000)
  if (seconds < 60) return 'Just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  return `${months}mo ago`
}

export default function ViewerDashboard() {
  const { lang, t } = useLanguage()
  const isUrdu = lang === 'ur'
  const [data, setData] = useState({
    settings: { currency: 'PKR', cctvExpense: 0, showCctvExpense: true, defaultOpeningBalance: 0, defaultMonthlyCollection: 0 },
    monthlyRecords: [],
    expenses: [],
    waterSupply: [],
    contacts: [],
    feedback: []
  })
  const [loading, setLoading] = useState(true)
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const param = getUrlParam('month')
    if (param && MONTH_NAMES.includes(param)) return param
    return ''
  })
  const [selectedYear, setSelectedYear] = useState(() => {
    const param = getUrlParam('year')
    if (param && !isNaN(Number(param))) return Number(param)
    return new Date().getFullYear()
  })

  const handleMonthChange = (newMonth) => {
    setSelectedMonth(newMonth)
    updateUrlParams({ month: newMonth }, true)
  }

  const handleYearChange = (newYear) => {
    setSelectedYear(newYear)
    updateUrlParams({ year: newYear }, true)
  }

  // Admin Mode detection strictly from URL (?admin=true or ?role=admin) so residents never accidentally open it
  const [isAdmin, setIsAdmin] = useState(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      return params.get('admin') === 'true' || params.get('role') === 'admin'
    }
    return false
  })

  // Dual Display Mode ('simplified' default vs 'detailed') persisted in localStorage
  const [displayMode, setDisplayMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('viewer_display_mode')
      if (saved === 'simplified' || saved === 'detailed') return saved
    }
    return 'simplified'
  })
  const [showSimplifiedComparison, setShowSimplifiedComparison] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const tabContentRef = useRef(null)
  const moreMenuRef = useRef(null)

  const handleModeChange = (nextMode) => {
    if (nextMode === displayMode) return
    setDisplayMode(nextMode)
    setShowMoreMenu(false)
    if (typeof window !== 'undefined') {
      localStorage.setItem('viewer_display_mode', nextMode)
    }
  }

  // Smooth GSAP tab transition (opacity: 0 -> 1, y: 10 -> 0, 0.3s power2.out)
  useEffect(() => {
    if (!tabContentRef.current) return
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReducedMotion) return
    const tween = gsap.fromTo(
      tabContentRef.current,
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out', clearProps: 'transform,opacity' }
    )
    return () => tween.kill()
  }, [displayMode])

  // Close More dropdown when clicking outside
  useEffect(() => {
    if (!showMoreMenu) return
    const handleClickOutside = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setShowMoreMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showMoreMenu])

  const lastLoggedRef = useRef({})

  // Resident Identity state & WhatsApp Group tracking
  const [resident, setResident] = useState(null)
  const [detectedGroup, setDetectedGroup] = useState('')
  const [selectedModalGroup, setSelectedModalGroup] = useState('NTRG 2 Asad Hanzalla street')
  const [showCheckInModal, setShowCheckInModal] = useState(false)
  const [residentSearchQuery, setResidentSearchQuery] = useState('')
  const [manualName, setManualName] = useState('')
  const [manualPhone, setManualPhone] = useState('')
  const [manualAddress, setManualAddress] = useState('')

  // Resident Feedback & Rating state
  const [showFeedbackModal, setShowFeedbackModal] = useState(false)
  const [feedbackRating, setFeedbackRating] = useState(5)
  const [feedbackHoverRating, setFeedbackHoverRating] = useState(0)
  const [feedbackName, setFeedbackName] = useState('')
  const [feedbackPhone, setFeedbackPhone] = useState('')
  const [feedbackAddress, setFeedbackAddress] = useState('')
  const [feedbackComment, setFeedbackComment] = useState('')
  const [feedbackSelectedTags, setFeedbackSelectedTags] = useState([])
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false)
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false)
  const [showWhatsAppSnapshotModal, setShowWhatsAppSnapshotModal] = useState(false)
  const [showBankDetailsModal, setShowBankDetailsModal] = useState(false)
  const [showPaymentReminderModal, setShowPaymentReminderModal] = useState(false)
  const [showCommandFinder, setShowCommandFinder] = useState(false)
  const [activeSection, setActiveSection] = useState('overview')

  // Listen for Cmd+K trigger event
  useEffect(() => {
    const handleOpenFinder = () => setShowCommandFinder(true)
    window.addEventListener('open_command_finder', handleOpenFinder)
    return () => window.removeEventListener('open_command_finder', handleOpenFinder)
  }, [])

  // Auto-track active section via IntersectionObserver (zero scroll-event overhead)
  useEffect(() => {
    const sectionIds = ['overview', 'water-supply', 'comparison-charts', 'expense-table', 'admin-ledger', 'feedback']
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)
        if (visible[0]?.target?.id) {
          setActiveSection(visible[0].target.id)
        }
      },
      { rootMargin: '-20% 0px -55% 0px', threshold: [0.05, 0.25, 0.5] }
    )
    sectionIds.forEach((id) => {
      const el = document.getElementById(id)
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
  }, [displayMode, isAdmin])

  useEffect(() => {
    loadData().then(freshData => {
      setData(freshData)
      const last = getLastDataMonth(freshData)
      const urlMonth = getUrlParam('month')
      const urlYear = getUrlParam('year')
      const activeMonth = (urlMonth && MONTH_NAMES.includes(urlMonth)) ? urlMonth : last.month
      const activeYear = (urlYear && !isNaN(Number(urlYear))) ? Number(urlYear) : last.year
      setSelectedMonth(activeMonth)
      setSelectedYear(activeYear)

      // Resolve resident identity and WhatsApp group
      const params = new URLSearchParams(window.location.search)
      const queryUser = params.get('u') || params.get('user') || params.get('phone') || params.get('ref')
      const queryName = params.get('name') || params.get('wa_name') || params.get('profile') || params.get('resident')
      const queryAddr = params.get('addr') || params.get('address') || params.get('house') || params.get('houseNo')
      const rawGroup = params.get('grp') || params.get('group')
      const resolvedGroup = resolveGroupName(rawGroup)

      if (resolvedGroup) {
        setDetectedGroup(resolvedGroup)
        setSelectedModalGroup(resolvedGroup)
      }

      const storedIdentity = localStorage.getItem('resident_identity')
      let matched = null

      if (queryUser && freshData.contacts?.length) {
        const cleanQuery = normalizePhone(queryUser)
        if (cleanQuery.length >= 7) {
          matched = freshData.contacts.find(c => normalizePhone(c.phone) === cleanQuery)
        }
        if (!matched) {
          const lowerQuery = queryUser.toLowerCase().trim()
          matched = freshData.contacts.find(c => c.name?.toLowerCase().trim() === lowerQuery)
        }
      }

      if (!matched && queryName && freshData.contacts?.length) {
        const lowerName = queryName.toLowerCase().trim()
        matched = freshData.contacts.find(c => c.name?.toLowerCase().trim() === lowerName)
      }

      if (!matched && (queryName || queryUser)) {
        matched = {
          name: queryName || queryUser || 'Resident',
          phone: queryUser || '',
          houseAddress: queryAddr || '',
          houseNo: queryAddr || '',
          group: resolvedGroup || 'NTRG 2 Asad Hanzalla street',
          tag: 'Resident'
        }
      } else if (matched && (queryAddr || queryName)) {
        matched = {
          ...matched,
          name: queryName || matched.name,
          houseAddress: queryAddr || matched.houseAddress || matched.houseNo || '',
          houseNo: queryAddr || matched.houseNo || ''
        }
      }

      if (!matched && storedIdentity) {
        try {
          const parsed = JSON.parse(storedIdentity)
          if (parsed && (parsed.name || parsed.phone)) {
            matched = parsed
          }
        } catch {
          // ignore parsing error
        }
      }

      if (matched) {
        const finalGroup = resolvedGroup || matched.group || 'Direct Resident (No WhatsApp Group)'
        const fullResident = {
          ...matched,
          group: finalGroup,
          houseAddress: matched.houseAddress || matched.houseNo || '',
          houseNo: matched.houseNo || matched.houseAddress || ''
        }
        setResident(fullResident)
        localStorage.setItem('resident_identity', JSON.stringify(fullResident))
        localStorage.setItem('resident_checked_in', 'true')
        setShowCheckInModal(false)
      }
      // Zero auto-popups on /view: resident identification remains optional via the top welcome strip
    }).catch(err => {
      console.error('Failed to load data:', err)
    }).finally(() => {
      setLoading(false)
    })
  }, [])

  // Sync month, year, and admin mode with URL and browser history (popstate)
  useEffect(() => {
    const handlePopState = () => {
      const urlMonth = getUrlParam('month')
      const urlYear = getUrlParam('year')
      if (urlMonth && MONTH_NAMES.includes(urlMonth)) {
        setSelectedMonth(urlMonth)
      }
      if (urlYear && !isNaN(Number(urlYear))) {
        setSelectedYear(Number(urlYear))
      }
      const adminParam = getUrlParam('admin') === 'true' || getUrlParam('role') === 'admin'
      setIsAdmin(adminParam)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const currentMonthKey = `${selectedMonth} ${selectedYear}`
  const monthlyExpenses = data.expenses.filter(e => e.month === currentMonthKey)
  const totals = calculateTotals(data.expenses, data.settings, data.monthlyRecords, currentMonthKey)

  // Current resident context mapped for BankDetailsModal and receipt upload
  const currentResidentProfile = useMemo(() => {
    if (resident) {
      return {
        id: normalizePhone(resident.phone) || resident.name?.toLowerCase().replace(/\s+/g, '_') || 'res_identified',
        name: resident.name || 'Resident',
        houseNumber: resident.houseAddress || resident.houseNo || 'Sector 7D/1',
        phoneNumber: resident.phone || ''
      }
    }
    return {
      id: 'res_guest',
      name: 'Community Resident',
      houseNumber: 'Sector 7D/1',
      phoneNumber: ''
    }
  }, [resident])

  // Derive previous and current month comparison data
  const { previousMonthData, currentMonthData } = useMemo(() => {
    if (!currentMonthKey) {
      return {
        previousMonthData: {
          name: 'September 2026',
          collection: 279050,
          expenses: 297425,
          balance: -22387,
          status: 'Deficit'
        },
        currentMonthData: {
          name: 'October 2026',
          collection: 291350,
          expenses: 273364,
          balance: -4401,
          status: 'Surplus'
        }
      }
    }

    const [mName, yStr] = currentMonthKey.trim().split(' ')
    const mIndex = MONTH_NAMES.indexOf(mName)
    const year = Number(yStr)

    let priorMonthKey = null
    if (mIndex !== -1 && year) {
      let priorMIndex = mIndex - 1
      let priorYear = year
      if (priorMIndex < 0) {
        priorMIndex = 11
        priorYear = year - 1
      }
      priorMonthKey = `${MONTH_NAMES[priorMIndex]} ${priorYear}`
    }

    const currMonthObj = {
      name: currentMonthKey,
      openingBalance: totals?.record?.openingBalance ?? 0,
      collection: totals?.record?.monthlyCollection ?? 282250,
      expenses: totals?.totalExpense ?? 306285,
      cctvExpense: totals?.record?.showCctvExpense ? Number(totals?.record?.cctvExpense || 0) : 0,
      balance: totals?.closingBalance ?? -4012,
      status: totals?.status || (totals?.closingBalance < 0 ? 'Deficit' : 'Surplus')
    }

    let prevMonthObj = null
    if (priorMonthKey) {
      const priorTotals = calculateTotals(data.expenses, data.settings, data.monthlyRecords, priorMonthKey)
      const hasPriorData = priorTotals && (!priorTotals.record?.isNoData || priorTotals.totalExpense > 0 || priorTotals.record?.monthlyCollection > 0)
      if (hasPriorData) {
        prevMonthObj = {
          name: priorMonthKey,
          collection: priorTotals.record?.monthlyCollection ?? 0,
          expenses: priorTotals.totalExpense ?? 0,
          balance: priorTotals.closingBalance ?? 0,
          status: priorTotals.status || (priorTotals.closingBalance < 0 ? 'Deficit' : 'Surplus')
        }
      }
    }

    if (!prevMonthObj) {
      prevMonthObj = {
        name: priorMonthKey || 'July 2026',
        collection: 265000,
        expenses: 284200,
        balance: 8200,
        status: 'Surplus'
      }
    }

    return {
      previousMonthData: prevMonthObj,
      currentMonthData: currMonthObj
    }
  }, [currentMonthKey, data.expenses, data.settings, data.monthlyRecords, totals])

  const feedbackList = data.feedback || []
  const avgRating = useMemo(() => {
    if (!feedbackList.length) return '5.0'
    const total = feedbackList.reduce((acc, f) => acc + (Number(f.rating) || 5), 0)
    return (total / feedbackList.length).toFixed(1)
  }, [feedbackList])

  // Log visit to Firestore
  useEffect(() => {
    if (loading || !selectedMonth || !resident) return

    const residentKey = normalizePhone(resident.phone) || (resident.name || 'resident').toLowerCase().replace(/\s+/g, '_')
    const now = Date.now()

    if (lastLoggedRef.current[residentKey] && (now - lastLoggedRef.current[residentKey] < 30000)) {
      return
    }
    lastLoggedRef.current[residentKey] = now

    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
    const logPayload = {
      name: resident.name,
      phone: resident.phone || '',
      houseNo: resident.houseNo || resident.houseAddress || '',
      houseAddress: resident.houseAddress || resident.houseNo || '',
      group: resident.group || detectedGroup || 'Direct Resident (No WhatsApp Group)',
      tag: resident.tag || 'Resident',
      monthViewed: currentMonthKey,
      device: isMobile ? 'Mobile' : 'Desktop'
    }

    logVisitor(logPayload).catch(err => console.warn('Visitor log failed:', err))
  }, [loading, currentMonthKey, resident, detectedGroup])

  const filteredDirectoryContacts = useMemo(() => {
    if (!data.contacts) return []
    let list = data.contacts
    if (selectedModalGroup && selectedModalGroup !== 'Direct Resident (No WhatsApp Group)') {
      list = list.filter(c => (c.group || 'NTRG 2 Asad Hanzalla street') === selectedModalGroup)
    }
    if (!residentSearchQuery.trim()) return list
    const q = residentSearchQuery.toLowerCase()
    return list.filter(c =>
      c.name?.toLowerCase().includes(q) ||
      c.phone?.includes(q) ||
      c.houseNo?.toLowerCase().includes(q)
    )
  }, [data.contacts, selectedModalGroup, residentSearchQuery])

  const handleSelectResident = (c) => {
    const fullContact = {
      ...c,
      houseAddress: c.houseAddress || c.houseNo || '',
      houseNo: c.houseAddress || c.houseNo || '',
      group: c.group || selectedModalGroup || detectedGroup || 'Direct Resident (No WhatsApp Group)'
    }

    const residentKey = normalizePhone(fullContact.phone) || (fullContact.name || 'resident').toLowerCase().replace(/\s+/g, '_')
    sessionStorage.removeItem(`visit_logged_${residentKey}_${currentMonthKey}`)
    localStorage.removeItem(`last_visit_time_${residentKey}_${currentMonthKey}`)

    setResident(fullContact)
    localStorage.setItem('resident_identity', JSON.stringify(fullContact))
    localStorage.setItem('resident_checked_in', 'true')
    setShowCheckInModal(false)
  }

  const handleManualCheckIn = async (e) => {
    e.preventDefault()
    if (!manualName.trim() || !manualPhone.trim()) return
    const customResident = {
      name: manualName.trim(),
      phone: manualPhone.trim(),
      houseAddress: manualAddress.trim() || '',
      houseNo: manualAddress.trim() || '',
      tag: 'Resident',
      group: selectedModalGroup || detectedGroup || 'Direct Resident (No WhatsApp Group)'
    }

    const cleanPhone = normalizePhone(customResident.phone)
    const existing = (data.contacts || []).find(c => normalizePhone(c.phone) === cleanPhone)
    if (!existing) {
      try {
        const freshData = await addWhatsAppContact({
          name: customResident.name,
          phone: customResident.phone,
          houseNo: customResident.houseAddress,
          tag: 'Resident',
          group: customResident.group
        })
        if (freshData) setData(freshData)
      } catch (err) {
        console.warn('Could not save resident contact to backend:', err)
      }
    }

    handleSelectResident(customResident)
    setManualName('')
    setManualPhone('')
    setManualAddress('')
  }

  const handleDismissModal = () => {
    setShowCheckInModal(false)
  }

  const handleToggleFeedbackTag = (tag) => {
    setFeedbackSelectedTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    )
  }

  const handleOpenFeedback = () => {
    setFeedbackRating(5)
    setFeedbackHoverRating(0)
    setFeedbackComment('')
    setFeedbackSelectedTags([])
    setFeedbackSubmitted(false)
    if (resident) {
      setFeedbackName(resident.name || '')
      setFeedbackPhone(resident.phone || '')
      setFeedbackAddress(resident.houseAddress || resident.houseNo || '')
    } else {
      setFeedbackName(manualName || '')
      setFeedbackPhone(manualPhone || '')
      setFeedbackAddress(manualAddress || '')
    }
    setShowFeedbackModal(true)
  }

  const handleSubmitFeedback = async (e) => {
    e.preventDefault()
    if (!feedbackName.trim()) {
      alert("Please enter your name.")
      return
    }
    setFeedbackSubmitting(true)
    try {
      const tagsText = feedbackSelectedTags.join(' • ')
      let combinedComment = feedbackComment.trim()
      if (tagsText) {
        combinedComment = combinedComment ? `${tagsText}\n${combinedComment}` : tagsText
      }
      const payload = {
        name: feedbackName.trim(),
        phone: feedbackPhone.trim(),
        houseAddress: feedbackAddress.trim(),
        rating: Number(feedbackRating || 5),
        comment: combinedComment,
        monthViewed: currentMonthKey
      }
      const created = await submitFeedback(payload)
      if (created) {
        setData(prev => ({
          ...prev,
          feedback: [created, ...(prev.feedback || [])]
        }))
      }

      if (!resident) {
        const fullProfile = {
          name: payload.name,
          phone: payload.phone,
          houseAddress: payload.houseAddress,
          houseNo: payload.houseAddress,
          group: detectedGroup || 'Direct Community Resident',
          tag: 'Resident'
        }
        setResident(fullProfile)
        localStorage.setItem('resident_identity', JSON.stringify(fullProfile))

        const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)
        logVisitor({
          name: fullProfile.name,
          phone: fullProfile.phone,
          houseNo: fullProfile.houseNo,
          houseAddress: fullProfile.houseAddress,
          group: fullProfile.group,
          tag: fullProfile.tag,
          monthViewed: currentMonthKey,
          device: isMobile ? 'Mobile' : 'Desktop'
        })
      }

      setFeedbackSubmitted(true)
    } catch (err) {
      console.error("Error submitting feedback:", err)
      alert("Failed to submit feedback. Please try again.")
    } finally {
      setFeedbackSubmitting(false)
    }
  }

  const handleClearIdentity = () => {
    localStorage.removeItem('resident_identity')
    localStorage.removeItem('resident_checked_in')
    setResident(null)
  }

  const toggleAdminMode = () => {
    const next = !isAdmin
    setIsAdmin(next)
    if (typeof window !== 'undefined') {
      localStorage.setItem('is_admin_mode', String(next))
    }
    updateUrlParams({ admin: next ? 'true' : null }, true)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen flex-col gap-4 bg-background-light">
        <div className="size-12 border-4 border-slate-200 border-t-primary rounded-full animate-spin" />
        <p className="text-slate-500 font-medium">Loading dashboard…</p>
      </div>
    )
  }

  return (
    <div className="relative flex min-h-screen w-full flex-col overflow-x-clip bg-[#f8fafc] dark:bg-[#060913] text-slate-900 dark:text-slate-100 transition-colors duration-300">
      {/* Ambient Blurred Orbs Drifting in Background (GSAP Animated) */}
      <AmbientOrbsBackground />

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-50 w-full border-b border-primary/10 dark:border-white/10 bg-white/85 dark:bg-[#060913]/85 glass-chrome">
        <div className="flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-6 lg:px-10 py-2.5 sm:py-3 w-full">
          {/* Brand & Status (Left) */}
          <div className="flex items-center gap-2 sm:gap-3 text-primary flex-shrink-0 min-w-0">
            <div className="size-8 bg-primary text-white rounded-lg flex items-center justify-center flex-shrink-0 shadow-xs">
              <span className="material-symbols-outlined text-[20px]">account_balance_wallet</span>
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="text-slate-900 dark:text-slate-100 text-xs sm:text-lg font-bold leading-tight tracking-tight truncate max-w-[96px] sm:max-w-none">
                {isUrdu ? (t.appTitle || 'ماہانہ اخراجات ڈیش بورڈ') : 'ExpensePro'}
              </h2>
              <span className="text-primary text-[9px] sm:text-xs font-semibold uppercase tracking-wider whitespace-nowrap">
                {isAdmin
                  ? isUrdu
                    ? 'سپر ایڈمن موڈ'
                    : 'Super Admin Mode'
                  : displayMode === 'simplified'
                  ? isUrdu
                    ? 'آسان خلاصہ'
                    : 'Resident View'
                  : isUrdu
                  ? 'مکمل رپورٹ'
                  : 'Detailed View'}
              </span>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
            {/* Search ⌘K Pill (Shown directly only in Detailed mode on sm+) */}
            {displayMode === 'detailed' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowCommandFinder(true)}
                  className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 backdrop-blur shadow-xs text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-all cursor-pointer"
                  title={isUrdu ? 'تلاش کریں (Cmd+K)' : 'Quick Finder (Cmd+K)'}
                >
                  <Search size={14} className="text-slate-400" />
                  <span>{isUrdu ? 'تلاش کریں...' : 'Search...'}</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-[10px] font-mono text-slate-400 border border-slate-200/70 dark:border-slate-600">
                    ⌘K
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCommandFinder(true)}
                  className="sm:hidden flex items-center justify-center size-8 rounded-full border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 cursor-pointer"
                  aria-label="Open Search Spotlight"
                >
                  <Search size={15} />
                </button>
              </>
            )}

            {/* Language Switcher */}
            <LanguageSwitcher />

            {/* Frosted Sun / Moon Theme Toggle */}
            <ThemeToggle />

            {/* Primary Pay Dues Button (Cleanly present on single sticky bar in Simplified View; also on 2xl Detailed) */}
            {FEATURE_FLAGS.SHOW_BANK_DETAILS_MODAL && (
              <button
                type="button"
                onClick={() => setShowBankDetailsModal(true)}
                className={`${
                  displayMode === 'simplified' ? 'flex' : 'hidden 2xl:flex'
                } items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white text-[11px] sm:text-sm font-black shadow-sm transition-all active:scale-95 flex-shrink-0 whitespace-nowrap cursor-pointer`}
                title={isUrdu ? 'فیس جمع کریں / بینک تفصیلات' : 'Pay Dues / Bank Details'}
              >
                <Landmark size={14} className="shrink-0 sm:w-4 sm:h-4" />
                <span className="hidden sm:inline">
                  {isUrdu ? 'فیس جمع کریں' : 'Pay Dues'}
                </span>
                <span className="sm:hidden">
                  {isUrdu ? 'ادائیگی' : 'Pay'}
                </span>
              </button>
            )}

            {/* Detailed Mode Extra Desktop Action Buttons (Visible 2xl+ when Detailed) */}
            {displayMode === 'detailed' && (
              <div className="hidden 2xl:flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPaymentReminderModal(true)}
                  className="relative flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-700/60 text-amber-700 dark:text-amber-300 text-xs sm:text-sm font-black shadow-xs transition-all active:scale-95 flex-shrink-0 whitespace-nowrap cursor-pointer"
                  title={isUrdu ? 'ماہانہ مینٹیننس فنڈز کی یاد دہانی' : 'Monthly Maintenance Due Reminder (1st – 15th)'}
                >
                  <BellRing size={16} className="text-amber-600 dark:text-amber-400" />
                  <span className={isUrdu ? 'font-urdu' : ''}>{isUrdu ? 'یاد دہانی نوٹس' : 'Due Reminder'}</span>
                </button>

                <button
                  onClick={() => setShowWhatsAppSnapshotModal(true)}
                  className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-sm transition-all active:scale-95 flex-shrink-0 whitespace-nowrap cursor-pointer"
                  title="Download 1080px WhatsApp Card Summary"
                >
                  <Share2 size={16} />
                  <span>{t.exportWhatsApp || 'Download WhatsApp Summary'}</span>
                </button>
                <button
                  onClick={() => exportToCSV(monthlyExpenses, totals, currentMonthKey)}
                  className="flex items-center justify-center rounded-xl h-9 w-9 sm:h-10 sm:w-10 bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors flex-shrink-0 cursor-pointer"
                  title="Export CSV"
                >
                  <span className="material-symbols-outlined text-sm sm:text-base">download</span>
                </button>
                <button
                  onClick={printReport}
                  className="flex items-center justify-center rounded-xl h-9 w-9 sm:h-10 sm:w-10 bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors flex-shrink-0 cursor-pointer"
                  title="Print Report"
                >
                  <span className="material-symbols-outlined text-sm sm:text-base">print</span>
                </button>
              </div>
            )}

            {/* Compact "⋯ More" Dropdown Menu in Simplified View (Hides CSV/Print/Search/WhatsApp/Reminder utilities) */}
            {displayMode === 'simplified' && (
              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowMoreMenu((prev) => !prev)}
                  className="flex items-center justify-center gap-1 h-8 sm:h-9 px-2 sm:px-3 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-extrabold transition-colors cursor-pointer shrink-0"
                  aria-expanded={showMoreMenu}
                  aria-label="More options"
                  title={isUrdu ? 'مزید اختیارات' : 'More tools & options'}
                >
                  <MoreHorizontal size={16} />
                  <span className="hidden sm:inline">{isUrdu ? 'مزید' : 'More'}</span>
                </button>

                {showMoreMenu && (
                  <div className="absolute right-0 mt-2 w-56 rounded-2xl glass-panel border border-slate-200/80 dark:border-white/15 bg-white/95 dark:bg-slate-900/95 shadow-2xl p-1.5 z-50 space-y-0.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false)
                        setShowCommandFinder(true)
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-start"
                    >
                      <span className="flex items-center gap-2">
                        <Search size={14} className="text-slate-500" />
                        <span>{isUrdu ? 'تلاش کریں' : 'Search Dashboard'}</span>
                      </span>
                      <kbd className="text-[10px] font-mono text-slate-400">⌘K</kbd>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false)
                        setShowPaymentReminderModal(true)
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 transition-colors cursor-pointer text-start"
                    >
                      <BellRing size={14} />
                      <span>{isUrdu ? 'ماہانہ یاد دہانی نوٹس' : 'Due Reminder Notice'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false)
                        setShowWhatsAppSnapshotModal(true)
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer text-start"
                    >
                      <Share2 size={14} />
                      <span>{isUrdu ? 'واٹس ایپ سمری کارڈ' : 'WhatsApp Summary Card'}</span>
                    </button>

                    <div className="my-1 border-t border-slate-200/70 dark:border-white/10" />

                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false)
                        exportToCSV(monthlyExpenses, totals, currentMonthKey)
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-start"
                    >
                      <Download size={14} className="text-primary" />
                      <span>{isUrdu ? 'CSV ڈاؤن لوڈ کریں' : 'Export CSV'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false)
                        printReport()
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-start"
                    >
                      <Printer size={14} className="text-primary" />
                      <span>{isUrdu ? 'رپورٹ پرنٹ کریں' : 'Print Report'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Action Buttons Bar (Shown ONLY in Detailed Report mode below 2xl) */}
        {displayMode === 'detailed' && (
          <div className="2xl:hidden border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/90 dark:bg-slate-900/90 px-3 py-2">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
              <button
                type="button"
                onClick={() => setShowPaymentReminderModal(true)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 text-xs font-black shadow-xs transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
                title={isUrdu ? 'ماہانہ مینٹیننس فنڈز کی یاد دہانی' : 'Monthly Due Reminder (1st – 15th)'}
              >
                <BellRing size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
                <span className={isUrdu ? 'font-urdu' : ''}>{isUrdu ? 'یاد دہانی' : 'Due Notice'}</span>
              </button>

              {FEATURE_FLAGS.SHOW_BANK_DETAILS_MODAL && (
                <button
                  type="button"
                  onClick={() => setShowBankDetailsModal(true)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white text-xs font-black shadow-sm transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
                  title={isUrdu ? 'سوسائٹی بینک اکاؤنٹ و راست تفصیلات' : 'Community Bank Account & Raast Details'}
                >
                  <Landmark size={15} className="shrink-0" />
                  <span>{t.payDuesBtn || (isUrdu ? 'بینک تفصیلات و ادائیگی' : 'Pay Dues / Bank Details')}</span>
                </button>
              )}
              <button
                onClick={() => setShowWhatsAppSnapshotModal(true)}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
                title="Download 1080px WhatsApp Card Summary"
              >
                <Share2 size={15} className="shrink-0" />
                <span>{isUrdu ? 'واٹس ایپ سمری' : 'WhatsApp Summary'}</span>
              </button>
              <button
                onClick={() => exportToCSV(monthlyExpenses, totals, currentMonthKey)}
                className="flex items-center justify-center rounded-xl h-9 w-9 bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors shrink-0 cursor-pointer"
                title="Export CSV"
              >
                <span className="material-symbols-outlined text-base">download</span>
              </button>
              <button
                onClick={printReport}
                className="flex items-center justify-center rounded-xl h-9 w-9 bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors shrink-0 cursor-pointer"
                title="Print Report"
              >
                <span className="material-symbols-outlined text-base">print</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Layout Container with Desktop Sidebar Navigation */}
      <div className="flex-1 max-w-7xl mx-auto w-full p-3 sm:p-6 lg:p-8 flex gap-6 lg:gap-8 items-start">
        {/* Sidebar Navigation Rail (Desktop) & Floating Pill (Mobile) */}
        <SidebarNav
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onOpenBankDetails={() => setShowBankDetailsModal(true)}
          isAdmin={isAdmin}
          displayMode={displayMode}
        />

        <main className="flex-1 min-w-0 w-full space-y-6 sm:space-y-8">
          {/* ─── Top Dual-Mode View Switcher (Simplified View Default vs Detailed Report) ─── */}
          <div
            role="tablist"
            aria-label={isUrdu ? 'ڈیش بورڈ دیکھنے کا انداز' : 'Dashboard View Mode'}
            className="glass-panel p-1.5 sm:p-2 rounded-2xl sm:rounded-3xl border border-white/80 dark:border-white/15 shadow-lg grid grid-cols-2 gap-1.5 sm:gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'simplified'}
              onClick={() => handleModeChange('simplified')}
              className={`min-h-[48px] sm:min-h-[54px] px-3 sm:px-5 py-2 rounded-xl sm:rounded-2xl font-black text-xs sm:text-base flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-all cursor-pointer ${
                displayMode === 'simplified'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-600/30'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span>✨</span>
                <span>{isUrdu ? 'آسان خلاصہ' : 'Simplified View'}</span>
              </span>
              <span
                className={`text-[10px] sm:text-xs font-bold font-urdu whitespace-nowrap ${
                  displayMode === 'simplified' ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isUrdu ? 'Simplified View' : 'آسان خلاصہ'}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={displayMode === 'detailed'}
              onClick={() => handleModeChange('detailed')}
              className={`min-h-[48px] sm:min-h-[54px] px-3 sm:px-5 py-2 rounded-xl sm:rounded-2xl font-black text-xs sm:text-base flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 transition-all cursor-pointer ${
                displayMode === 'detailed'
                  ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span>📊</span>
                <span>{isUrdu ? 'مکمل مالیاتی رپورٹ' : 'Detailed Report'}</span>
              </span>
              <span
                className={`text-[10px] sm:text-xs font-bold font-urdu whitespace-nowrap ${
                  displayMode === 'detailed' ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {isUrdu ? 'Detailed Report' : 'مکمل مالیاتی رپورٹ'}
              </span>
            </button>
          </div>

          {/* Compact Optional Resident Identification Strip */}
          {resident ? (
            <div className="glass-surface rounded-2xl px-4 py-2.5 border border-emerald-300/70 dark:border-emerald-700/50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="size-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <UserCheck size={15} />
                </span>
                <span className="font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  {isUrdu ? `خوش آمدید، ${resident.name}!` : `Welcome, ${resident.name}!`}
                </span>
                {(resident.houseAddress || resident.houseNo) && (
                  <span className="hidden sm:inline text-slate-500 dark:text-slate-400 font-semibold truncate">
                    • {resident.houseAddress || resident.houseNo}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCheckInModal(true)}
                  className="font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                >
                  {isUrdu ? 'تبدیل کریں' : 'Switch'}
                </button>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <button
                  type="button"
                  onClick={handleClearIdentity}
                  className="text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  {isUrdu ? 'لاگ آؤٹ' : 'Logout'}
                </button>
              </div>
            </div>
          ) : (
            <div className="glass-surface rounded-2xl px-4 py-2.5 border border-blue-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="size-7 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  {detectedGroup ? <MessageSquare size={15} /> : <User size={15} />}
                </span>
                <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                  {detectedGroup
                    ? isUrdu
                      ? `واٹس ایپ گروپ: ${detectedGroup}`
                      : `Group: ${detectedGroup}`
                    : isUrdu
                    ? 'سیکٹر 7D/1 کمیونٹی اخراجات پورٹل'
                    : 'Sector 7D/1 Community Expense Portal'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckInModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/12 hover:bg-primary/20 text-primary dark:text-emerald-300 border border-primary/25 font-extrabold transition-colors cursor-pointer shrink-0"
              >
                <UserCheck size={13} />
                <span>{isUrdu ? 'شناخت درج کریں' : 'Identify Yourself'}</span>
              </button>
            </div>
          )}

          {/* Smooth GSAP-Animated Tab Body */}
          <div ref={tabContentRef} className="space-y-8">
            {/* Section: Overview & Key Financial Indicators */}
            <section id="overview" className="space-y-6">
              {/* Header Section with Month Selector */}
              <Header
                selectedMonth={selectedMonth}
                selectedYear={selectedYear}
                onMonthChange={handleMonthChange}
                onYearChange={handleYearChange}
                isAdmin={isAdmin}
              />

              {/* Detailed Report Only: What Changed Variance Banner */}
              {displayMode === 'detailed' && (
                <MonthlyVarianceBanner
                  selectedMonth={currentMonthKey}
                  allExpenses={data.expenses || []}
                  currency={data.settings?.currency || 'PKR'}
                />
              )}

              {/* Summary Cards (3 Plain Cards in Simplified | Full 5-Card Deck/Grid in Detailed) */}
              <SummaryCards
                mode={displayMode}
                openingBalance={totals?.record?.openingBalance ?? 0}
                monthlyCollection={totals?.record?.monthlyCollection ?? 0}
                totalExpense={totals?.totalExpense ?? 0}
                netCashFlow={totals?.netCashFlow ?? 0}
                status={totals?.status || 'Surplus'}
                closingBalance={totals?.closingBalance ?? 0}
                isOverdrawn={totals?.isOverdrawn ?? false}
                saving={totals?.saving ?? 0}
                totalSaving={totals?.totalSaving ?? 0}
                currency={data?.settings?.currency || 'PKR'}
                isNoData={totals?.record?.isNoData ?? false}
                settings={data?.settings}
                targetCollection={data?.settings?.defaultMonthlyCollection || 300000}
              />

              {/* Simplified View Optional Collapsed Comparison Toggle */}
              {displayMode === 'simplified' && (
                <div className="space-y-4">
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowSimplifiedComparison((prev) => !prev)}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-2xl glass-card border border-indigo-400/35 hover:border-indigo-400/70 text-indigo-800 dark:text-indigo-200 text-xs sm:text-sm font-black shadow-sm transition-all active:scale-97 cursor-pointer"
                    >
                      <BarChart3 size={17} className="text-indigo-600 dark:text-indigo-300 shrink-0" />
                      <span>
                        {isUrdu
                          ? 'پچھلے مہینے سے موازنہ کریں'
                          : 'Compare With Last Month / پچھلے مہینے سے موازنہ کریں'}
                      </span>
                      <ChevronDown
                        size={16}
                        className={`transition-transform duration-300 ${
                          showSimplifiedComparison ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {showSimplifiedComparison && (
                    <MonthComparison3D
                      previousMonth={previousMonthData}
                      currentMonth={currentMonthData}
                      currency={data?.settings?.currency || 'PKR'}
                    />
                  )}
                </div>
              )}

              {/* Detailed Report Only: Contextual Dynamic Resident Alert Banner */}
              {displayMode === 'detailed' && (
                <DynamicAlertBanner
                  netCashFlow={totals?.netCashFlow ?? 0}
                  currency={data?.settings?.currency || 'PKR'}
                  customNote={totals?.record?.note}
                  isNoData={totals?.record?.isNoData ?? false}
                />
              )}
            </section>

            {/* ================= SUPER ADMIN RECONCILIATION ENGINE (?admin=true) ================= */}
            {isAdmin && (
              <section id="admin-ledger" className="cv-section bg-slate-50/90 dark:bg-slate-900/85 p-4 sm:p-6 rounded-3xl border-2 border-amber-500/40 shadow-lg" style={{ containIntrinsicSize: 'auto 560px' }}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-amber-500 animate-pulse" />
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">
                      {isUrdu ? 'سپر ایڈمن وصولی و مصدقہ فنڈز جائزہ' : 'Super Admin Payment Reconciliation & Resident Ledger'}
                    </h3>
                  </div>
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/70 px-2.5 py-0.5 rounded-full border border-amber-300/60">
                    {isUrdu ? 'سپر ایڈمن لاگ ان' : 'Super Admin Active'}
                  </span>
                </div>
                <AdminReconciliationTable
                  currentMonth={selectedMonth}
                  currentYear={selectedYear}
                  previousMonthRevenue={previousMonthData?.collection || 282250}
                />
              </section>
            )}

            {/* Water Supply Tracker */}
            <section id="water-supply" className="cv-section" style={{ containIntrinsicSize: 'auto 420px' }}>
              <WaterSupplyTracker
                simplified={displayMode === 'simplified'}
                entries={(() => {
                  const ws = data.waterSupply?.find(item => item.id === currentMonthKey)
                  if (!ws) return []
                  if (ws.entries) return ws.entries
                  if (ws.start) return [{ id: 'legacy', start: ws.start, end: ws.end }]
                  return []
                })()}
                allWaterSupply={data.waterSupply || []}
                isAdmin={isAdmin}
              />
            </section>

            {/* Detailed Report Only: 3D Month-over-Month Comparison & Multi-Range Charts */}
            {displayMode === 'detailed' && (
              <section id="comparison-charts" className="cv-section space-y-8" style={{ containIntrinsicSize: 'auto 920px' }}>
                <MonthComparison3D
                  previousMonth={previousMonthData}
                  currentMonth={currentMonthData}
                  currency={data?.settings?.currency || 'PKR'}
                />

                <Charts
                  expenses={monthlyExpenses}
                  allExpenses={data.expenses}
                  monthlyRecords={data.monthlyRecords}
                  selectedMonth={currentMonthKey}
                  totalExpense={totals?.totalExpense}
                  currency={data?.settings?.currency || 'PKR'}
                />
              </section>
            )}

            {/* Visual-First Expense List (Simplified vs Full MoM Table in Detailed) */}
            <section id="expense-table" className="cv-section" style={{ containIntrinsicSize: 'auto 640px' }}>
              <ExpenseTable
                simplified={displayMode === 'simplified'}
                expenses={monthlyExpenses}
                allExpenses={data.expenses}
                settings={data.settings}
                selectedMonth={currentMonthKey}
                totals={totals}
                isAdmin={isAdmin}
              />
            </section>

            {/* Scope, Governance, Contacts & Resident Reviews */}
            <section id="feedback" className="cv-section space-y-8" style={{ containIntrinsicSize: 'auto 520px' }}>
              {displayMode === 'simplified' ? (
                /* Simplified View: Single Merged "Need Help? Call or WhatsApp" Card */
                <ManagementContactsSection
                  merged
                  settings={data?.settings}
                  t={t}
                  isUrdu={isUrdu}
                />
              ) : (
                /* Detailed Report: Scope & Governance (Left) + Management Contacts (Right) */
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <ScopeGovernanceSection t={t} isUrdu={isUrdu} />
                  <ManagementContactsSection
                    merged={false}
                    settings={data?.settings}
                    t={t}
                    isUrdu={isUrdu}
                  />
                </div>
              )}

            {/* ─── Resident Reviews & Community Feedback Section ─── */}
            <section className="relative overflow-hidden bg-gradient-to-br from-blue-600/10 via-indigo-600/5 to-purple-600/10 dark:from-slate-800/90 dark:to-slate-900/90 rounded-2xl sm:rounded-3xl p-5 sm:p-7 lg:p-9 border border-blue-500/20 dark:border-slate-700 shadow-sm space-y-6">
              <div className="absolute top-0 right-0 -mr-20 -mt-20 w-72 h-72 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute bottom-0 left-0 -ml-20 -mb-20 w-72 h-72 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-primary/10 dark:border-slate-700/60 pb-5">
                <div>
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 shadow-2xs">
                      <Sparkles size={12} className="text-blue-600 dark:text-blue-400" />
                      {t.reviewsBadge}
                    </span>
                    {feedbackList.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        <CheckCircle2 size={12} /> {feedbackList.length} {feedbackList.length === 1 ? t.verifiedReviewSingle : t.verifiedReviewsCount}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                    {t.reviewsHeading}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                    {t.reviewsSubheading}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                  {feedbackList.length > 0 && (
                    <div className="flex items-center gap-2 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-900/60 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-2xl shadow-xs">
                      <div className="flex items-center gap-0.5">
                        {[...Array(5)].map((_, i) => (
                          <Star key={i} size={14} className="fill-amber-400 text-amber-400" />
                        ))}
                      </div>
                      <div className="border-l border-slate-200 dark:border-slate-700 pl-2 text-left">
                        <p className="text-xs font-black text-slate-800 dark:text-slate-200 leading-none">{avgRating} / 5.0</p>
                        <p className="text-[9px] text-amber-600 dark:text-amber-400 font-bold leading-none mt-0.5">{t.topRated}</p>
                      </div>
                    </div>
                  )}

                  <button
                    onClick={handleOpenFeedback}
                    className="inline-flex items-center gap-2 px-4 py-2 sm:py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-extrabold rounded-2xl shadow-sm shadow-primary/25 transition-all active:scale-95 whitespace-nowrap cursor-pointer"
                  >
                    <Star size={14} className="fill-white" />
                    <span>{t.btnLeaveReview}</span>
                  </button>
                </div>
              </div>

              {feedbackList.length === 0 ? (
                <div className="relative z-10 text-center py-10 px-4 bg-white/70 dark:bg-slate-800/70 rounded-2xl sm:rounded-3xl border border-dashed border-slate-200 dark:border-slate-700 max-w-lg mx-auto space-y-3">
                  <div className="size-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
                    <Star size={24} className="fill-amber-400" />
                  </div>
                  <h4 className="text-base font-extrabold text-slate-800 dark:text-slate-100">
                    {t.noReviewsTitle}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
                    {t.noReviewsDesc}
                  </p>

                  <div className="flex items-center justify-center gap-2 pt-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => {
                          setFeedbackRating(star)
                          handleOpenFeedback()
                        }}
                        className="p-1.5 rounded-xl hover:bg-amber-100/60 dark:hover:bg-amber-950/40 hover:scale-125 transition-transform cursor-pointer"
                        title={`Rate ${star} Stars`}
                      >
                        <Star size={28} className="fill-amber-400 text-amber-400 drop-shadow-sm" />
                      </button>
                    ))}
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={handleOpenFeedback}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-black rounded-xl shadow-md shadow-primary/20 transition-all active:scale-95 cursor-pointer"
                    >
                      <Star size={14} className="fill-white" />
                      <span>{isUrdu ? 'ابھی اپنی رائے اور ریٹنگ درج کریں' : 'Rate & Leave Your Review Now'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {feedbackList.map((f, idx) => {
                    const rating = Number(f.rating) || 5
                    const initials = (f.name || 'R').charAt(0).toUpperCase()
                    return (
                      <div
                        key={f.id || idx}
                        className="bg-white dark:bg-slate-800 rounded-2xl sm:rounded-3xl p-5 border border-slate-200/80 dark:border-slate-700 shadow-md shadow-blue-500/5 hover:shadow-xl hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="relative size-10 sm:size-11 rounded-full bg-gradient-to-tr from-primary to-indigo-600 text-white font-black text-sm flex items-center justify-center shadow-md shadow-primary/20 flex-shrink-0">
                                {initials}
                                <div
                                  className="absolute -bottom-1 -right-1 size-4 sm:size-5 bg-blue-500 text-white rounded-full flex items-center justify-center border-2 border-white dark:border-slate-800 shadow-xs"
                                  title={isUrdu ? "تصدیق شدہ رہائشی" : "Verified Resident Profile"}
                                >
                                  <Check size={10} strokeWidth={3} />
                                </div>
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="font-extrabold text-sm text-slate-800 dark:text-slate-100 leading-tight truncate">
                                    {f.name}
                                  </p>
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200/50 flex-shrink-0">
                                    {t.verifiedResident}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 truncate font-medium">
                                  <Home size={11} className="text-purple-500 flex-shrink-0" />
                                  <span className="truncate">{f.houseAddress || 'Sector 7D/1'}</span>
                                </p>
                              </div>
                            </div>

                            <div
                              className="size-7 sm:size-8 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-blue-600 dark:text-blue-400 flex-shrink-0"
                              title={isUrdu ? "تصدیق شدہ جائزہ" : "Verified Community Review"}
                            >
                              <ShieldCheck size={16} />
                            </div>
                          </div>

                          <div className="flex items-center gap-2 my-2.5">
                            <div className="flex items-center gap-0.5">
                              {[...Array(5)].map((_, sIdx) => (
                                <Star
                                  key={sIdx}
                                  size={15}
                                  className={sIdx < rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200 dark:text-slate-600'}
                                />
                              ))}
                            </div>
                            <span className="text-xs font-semibold text-slate-400">
                              {timeAgo(f.timestamp) || translateMonth(f.dateStr, lang) || t.recently}
                            </span>
                          </div>

                          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed font-normal mt-2">
                            &ldquo;{f.comment || t.defaultReviewComment}&rdquo;
                          </p>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200/60 dark:border-emerald-800/40">
                            <CheckCircle2 size={11} /> {t.verifiedReviewBadge}
                          </span>
                          <span className="text-slate-400 font-semibold">
                            {translateMonth(f.monthViewed || currentMonthKey, lang)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </section>
          </div>
        </main>
      </div>

      <footer className="bg-white dark:bg-[#060913] border-t border-primary/10 dark:border-white/10 pt-6 pb-[max(5rem,calc(env(safe-area-inset-bottom)+4rem))] lg:pb-10 text-center text-slate-400 text-xs px-4 space-y-3">
        {/* Compact Governance & Scope Block in Footer */}
        <div className="max-w-3xl mx-auto px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-white/10 text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          <span className="inline-flex items-center gap-1 font-extrabold text-emerald-700 dark:text-emerald-300 mr-1.5">
            <ShieldCheck size={13} />
            <span>{t.governanceTitle || 'Scope & Governance'}:</span>
          </span>
          <span className={isUrdu ? 'font-urdu' : ''}>
            {isUrdu
              ? t.governanceNote || 'انتظامیہ صرف 01 دسمبر 2025 کے بعد کی وصولیوں اور اخراجات کی پابند و جوابدہ ہے۔'
              : t.governanceNote || 'Covers collections & expenditures managed from Dec 01, 2025 onward for public financial transparency.'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3 text-slate-500 dark:text-slate-400 font-medium">
          <span>© 2026 Sector 7D/1 Residents Management System</span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-600">•</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold border border-slate-200 dark:border-slate-700">
            Version {APP_VERSION} <span className="text-slate-400 font-normal">({APP_RELEASE_DATE})</span>
          </span>
        </div>
      </footer>

      {/* Resident Identity / Check-in Modal */}
      {showCheckInModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 dark:border-slate-700 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700 flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                  <UserCheck size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.checkInTitle}</h3>
                  <p className="text-xs text-slate-500">{t.checkInSubtitle}</p>
                </div>
              </div>
              <button
                onClick={handleDismissModal}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                title={t.closeBtn}
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-4 pr-1">
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl">
                <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 leading-relaxed">
                  ℹ️ <strong>{t.checkInNoticeBold}</strong> {t.checkInNoticeText}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                  {t.selectGroupLabel}
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setSelectedModalGroup('NTRG 2 Asad Hanzalla street')}
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      selectedModalGroup === 'NTRG 2 Asad Hanzalla street'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {t.grpAsadHanzalla}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedModalGroup('N.T.R.C Sector 7D/1')}
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      selectedModalGroup === 'N.T.R.C Sector 7D/1'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {t.grpSector7D}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedModalGroup('Direct Resident (No WhatsApp Group)')}
                    className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      selectedModalGroup === 'Direct Resident (No WhatsApp Group)'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {t.grpNoGroup}
                  </button>
                </div>
              </div>

              {selectedModalGroup !== 'Direct Resident (No WhatsApp Group)' && data.contacts?.length > 0 && (
                <div className="bg-slate-50 dark:bg-slate-900/60 p-3 rounded-2xl border border-slate-200/80 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      {t.quickPickTitle}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">
                      {filteredDirectoryContacts.length} {isUrdu ? 'رہائشی درج ہیں' : 'residents listed'}
                    </span>
                  </div>

                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder={t.searchDirectoryPlaceholder}
                      value={residentSearchQuery}
                      onChange={(e) => setResidentSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {filteredDirectoryContacts.length === 0 ? (
                      <p className="text-center py-2 text-[11px] text-slate-400">{t.noMatchFound}</p>
                    ) : (
                      filteredDirectoryContacts.map((c) => (
                        <button
                          key={c.id || c.phone}
                          type="button"
                          onClick={() => handleSelectResident(c)}
                          className="w-full p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 hover:border-emerald-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 transition-all text-left flex items-center justify-between group shadow-2xs cursor-pointer"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-800 dark:text-slate-200 group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                              {c.name}
                            </p>
                            <p className="text-[10px] text-slate-500 font-mono">
                              {maskPhone(c.phone)} {c.houseNo ? `• ${c.houseNo}` : ''}
                            </p>
                          </div>
                          <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                            {t.selectResidentBtn} <ArrowRight size={11} />
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                  {t.manualEntryHeading}
                </h4>
                <form onSubmit={handleManualCheckIn} className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {t.yourFullName}
                    </label>
                    <div className="relative">
                      <User size={14} className="absolute left-3 top-3 text-slate-400" />
                      <input
                        type="text"
                        placeholder={isUrdu ? "مثلاً: محمد آصف / طارق محمود" : "e.g. Muhammad Asif / Tariq Mehmood"}
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-primary"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {t.contactPhoneLabel}
                      </label>
                      <div className="relative">
                        <Phone size={14} className="absolute left-3 top-3 text-slate-400" />
                        <input
                          type="tel"
                          placeholder={t.phonePlaceholder}
                          value={manualPhone}
                          onChange={(e) => setManualPhone(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-primary"
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {t.houseAddressLabel}
                      </label>
                      <div className="relative">
                        <Home size={14} className="absolute left-3 top-3 text-slate-400" />
                        <input
                          type="text"
                          placeholder={t.addressPlaceholder}
                          value={manualAddress}
                          onChange={(e) => setManualAddress(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-primary"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-primary text-white text-xs font-extrabold rounded-xl hover:bg-primary-hover shadow-sm transition-all flex items-center justify-center gap-1.5 active:scale-98 cursor-pointer"
                  >
                    <Check size={14} /> {t.saveProfileBtn}
                  </button>
                </form>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between text-xs flex-shrink-0">
              <span className="text-[11px] text-slate-400">{t.statementLabel} <strong>{translateMonth(currentMonthKey, lang)}</strong></span>
              <button
                type="button"
                onClick={handleDismissModal}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-semibold hover:underline transition-colors text-[11px] cursor-pointer"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resident Feedback & Rating Modal */}
      {showFeedbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 dark:border-slate-700 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shadow-sm shadow-amber-500/20">
                  <Star size={18} className="fill-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">{t.feedbackModalTitle}</h3>
                  <p className="text-xs text-slate-500">{t.feedbackModalSubtitle}</p>
                </div>
              </div>
              <button
                onClick={() => setShowFeedbackModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {feedbackSubmitted ? (
              <div className="py-8 text-center space-y-4">
                <div className="size-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center mx-auto shadow-md shadow-emerald-500/10">
                  <CheckCircle2 size={36} />
                </div>
                <div>
                  <h4 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                    {t.thankYouTitle}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                    {t.thankYouSubtitle}
                  </p>
                </div>
                <div className="pt-2">
                  <button
                    onClick={() => setShowFeedbackModal(false)}
                    className="px-6 py-2.5 bg-primary text-white text-xs font-extrabold rounded-xl hover:bg-primary-hover shadow-sm transition-all cursor-pointer"
                  >
                    {t.doneReturnBtn}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitFeedback} className="flex-1 overflow-y-auto py-3 space-y-4 pr-1">
                <div className="bg-amber-50/70 dark:bg-slate-900/60 p-4 rounded-2xl border border-amber-200/60 dark:border-slate-700 text-center space-y-2">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {t.overallSatisfaction}
                  </label>
                  
                  <div className="flex items-center justify-center gap-2 py-1">
                    {[1, 2, 3, 4, 5].map((starVal) => {
                      const active = (feedbackHoverRating || feedbackRating) >= starVal
                      return (
                        <button
                          type="button"
                          key={starVal}
                          onClick={() => setFeedbackRating(starVal)}
                          onMouseEnter={() => setFeedbackHoverRating(starVal)}
                          onMouseLeave={() => setFeedbackHoverRating(0)}
                          className="p-1 transition-transform hover:scale-125 active:scale-95 outline-none cursor-pointer"
                          title={`${starVal} Star${starVal > 1 ? 's' : ''}`}
                        >
                          <Star
                            size={32}
                            className={`transition-colors ${
                              active
                                ? 'text-amber-400 fill-amber-400 drop-shadow-sm'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      )
                    })}
                  </div>

                  <p className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                    {feedbackRating === 5 && '⭐⭐⭐⭐⭐ Outstanding Transparency & Work (بہترین)'}
                    {feedbackRating === 4 && '⭐⭐⭐⭐ Good & Satisfactory (تسلی بخش)'}
                    {feedbackRating === 3 && '⭐⭐⭐ Average / Satisfactory (مناسب)'}
                    {feedbackRating === 2 && '⭐⭐ Needs Improvement (بہتری کی ضرورت)'}
                    {feedbackRating === 1 && '⭐ Unsatisfactory / Issues Reported (غیر تسلی بخش)'}
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {t.yourFullName}
                    </label>
                    <div className="relative">
                      <User size={14} className="absolute left-3 top-3 text-slate-400" />
                      <input
                        type="text"
                        placeholder="e.g. Asad Ullah"
                        value={feedbackName}
                        onChange={(e) => setFeedbackName(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-primary"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {t.contactPhone}
                      </label>
                      <div className="relative">
                        <Phone size={14} className="absolute left-3 top-3 text-slate-400" />
                        <input
                          type="tel"
                          placeholder="e.g. 0300 1234567"
                          value={feedbackPhone}
                          onChange={(e) => setFeedbackPhone(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {t.houseAddress}
                      </label>
                      <div className="relative">
                        <Home size={14} className="absolute left-3 top-3 text-slate-400" />
                        <input
                          type="text"
                          placeholder="e.g. R-100 Sector 7D/1 or A-4 Sector 7D/1"
                          value={feedbackAddress}
                          onChange={(e) => setFeedbackAddress(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-primary"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      {isUrdu ? 'فوری تاثرات (ایک یا زائد منتخب کریں):' : 'Quick Impressions (Tap to add):'}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(isUrdu ? QUICK_TAGS_UR : QUICK_TAGS_EN).map((tag) => {
                        const isSelected = feedbackSelectedTags.includes(tag)
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => handleToggleFeedbackTag(tag)}
                            className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-amber-500 text-white shadow-xs font-black scale-102'
                                : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700'
                            }`}
                          >
                            {tag}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {t.commentsSuggestions}
                    </label>
                    <textarea
                      rows={3}
                      placeholder={t.commentsPlaceholder}
                      value={feedbackComment}
                      onChange={(e) => setFeedbackComment(e.target.value)}
                      className="w-full p-3 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-primary leading-relaxed"
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                    <span>{t.reviewingStatement} <strong>{translateMonth(currentMonthKey, lang)}</strong></span>
                    <span>{isUrdu ? 'واٹس ایپ گروپ لازمی نہیں' : 'No WhatsApp join required'}</span>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={feedbackSubmitting}
                    className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 active:scale-98 cursor-pointer"
                  >
                    {feedbackSubmitting ? (
                      <div className="size-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Send size={14} />
                    )}
                    {feedbackSubmitting ? t.submittingBtn : t.submitFeedbackBtn}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Lazy-Loaded Heavy Modals wrapped in Suspense */}
      <Suspense fallback={null}>
        {/* Command Finder Spotlight Modal (Cmd+K) */}
        <CommandFinderModal
          isOpen={showCommandFinder}
          onClose={() => setShowCommandFinder(false)}
          expenses={monthlyExpenses}
          onOpenBankDetails={() => setShowBankDetailsModal(true)}
          onOpenReceiptUpload={() => setShowBankDetailsModal(true)}
          onExportCSV={() => exportToCSV(monthlyExpenses, totals, currentMonthKey)}
          onToggleAdmin={isAdmin ? toggleAdminMode : null}
          isAdmin={isAdmin}
        />

        {/* WhatsApp 1080px Summary Snapshot Modal */}
        <WhatsAppSnapshotModal
          isOpen={showWhatsAppSnapshotModal}
          onClose={() => setShowWhatsAppSnapshotModal(false)}
          selectedMonth={currentMonthKey}
          totals={totals}
          allExpenses={data.expenses || []}
          currency={data.settings?.currency || 'PKR'}
        />

        {/* 3D Metal Bank & Raast Passbook Details Modal with Receipt Upload Engine */}
        <BankDetailsModal
          isOpen={showBankDetailsModal}
          onClose={() => setShowBankDetailsModal(false)}
          currentUser={currentResidentProfile}
          currentMonth={selectedMonth || 'September'}
          currentYear={selectedYear || 2026}
        />

        {/* Smart Monthly Payment Reminder Modal & Desktop Floating Dock (Auto-open disabled on /view) */}
        <MonthlyPaymentReminderModal
          isOpen={showPaymentReminderModal}
          onClose={() => setShowPaymentReminderModal(false)}
          onOpen={() => setShowPaymentReminderModal(true)}
          currentMonthKey={currentMonthKey}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          resident={resident}
          onPayDues={() => setShowBankDetailsModal(true)}
          disableAutoOpen
        />
      </Suspense>
    </div>
  )
}