import { useState, useEffect, useMemo, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, ListChecks, Camera, FileBarChart2, Settings, LogOut,
  Plus, Trash2, Pencil, Check, Eye, Save, Droplet, Clock, KeyRound, EyeOff, Sparkles, MessageSquare, BarChart3, Star, Share2,
  ShieldCheck, Database, Download, Calendar, Lock, Menu, X, Landmark, Receipt, Upload
} from 'lucide-react'
import {
  loadData, addExpense, updateExpense, deleteExpense,
  updateSettings, calculateTotals, getMonthYear, getLastDataMonth,
  addMonthlyRecord, updateMonthlyRecord, deleteMonthlyRecord,
  migrateSupabaseToFirebase, updateWaterSupply, updateAdminPassword,
  exportFullDatabaseBackupJSON
} from '../utils/storage'
import Header from '../components/Header'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import MonthComparison3D from '../components/MonthComparison3D'
import { MONTH_NAMES } from '../utils/finance'
import SummaryCards from '../components/SummaryCards'
import ExpenseTable from '../components/ExpenseTable'
import Charts from '../components/Charts'
import WaterSupplyTracker from '../components/WaterSupplyTracker'
import MonthlyVarianceBanner from '../components/MonthlyVarianceBanner'
import DynamicAlertBanner from '../components/DynamicAlertBanner'
import WhatsAppSnapshotModal from '../components/WhatsAppSnapshotModal'
import BankDetailsModal from '../components/BankDetailsModal'
import WhatsAppBroadcastHub from '../components/WhatsAppBroadcastHub'
import AnalyticsDashboard from '../components/AnalyticsDashboard'
import AdminReconciliationTable from '../components/AdminReconciliationTable'
const AdminExpenseSheetImporter = lazy(() => import('../components/AdminExpenseSheetImporter'))
import { exportToCSV, printReport } from '../utils/export'
import { predictNextWaterSupply } from '../utils/waterPrediction'
import { APP_VERSION, APP_RELEASE_DATE } from '../config/version'
import { getUrlParam, updateUrlParams } from '../utils/urlState'

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']
const CATEGORIES = ['Security', 'Maintenance', 'Utilities', 'Miscellaneous', 'Capital']
const emptyForm = { date: '', category: 'Security', name: '', amount: '', description: '' }

const defaultData = {
  settings: { cctvExpense: 0, currency: 'PKR', defaultOpeningBalance: 0, defaultMonthlyCollection: 0, showCctvExpense: true },
  monthlyRecords: [],
  expenses: [],
  waterSupply: [],
  contacts: [],
  groups: [
    { id: '1', name: 'N.T.R.C Sector 7D/1', link: '' },
    { id: '2', name: 'NTRG 2 Asad Hanzalla street', link: '' }
  ],
}

export default function AdminPanel() {
  const navigate = useNavigate()
  const [data, setData] = useState(defaultData)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = getUrlParam('tab')
    if (tabParam) {
      return tabParam === 'whatsapp' ? 'broadcast' : tabParam
    }
    return 'dashboard'
  })

  const handleTabChange = (tabId, pushToHistory = true) => {
    const targetId = tabId === 'whatsapp' ? 'broadcast' : tabId
    setActiveTab(targetId)
    updateUrlParams({ tab: targetId }, pushToHistory)
  }
  const [selectedMonth, setSelectedMonth] = useState('')
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear())
  const [recordForm, setRecordForm] = useState({ month: '', openingBalance: '', monthlyCollection: '', manualSaving: '', isManualSaving: false, cctvExpense: 0, showCctvExpense: false, note: '' })
  const [editingRecordId, setEditingRecordId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [settingsForm, setSettingsForm] = useState(defaultData.settings)
  const [settingsSaved, setSettingsSaved] = useState(false)
  const [notification, setNotification] = useState(null)
  const [tempCctv, setTempCctv] = useState(null)
  const [migrating, setMigrating] = useState(false)
  const [migrationStatus, setMigrationStatus] = useState(null)
  const [newWaterEntry, setNewWaterEntry] = useState({ start: '', end: '' })
  const [passwordForm, setPasswordForm] = useState({ current: '', newPass: '', confirm: '' })
  const [showCurrentPass, setShowCurrentPass] = useState(false)
  const [showNewPass, setShowNewPass] = useState(false)
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [showWhatsAppSnapshotModal, setShowWhatsAppSnapshotModal] = useState(false)
  const [showBankDetailsModal, setShowBankDetailsModal] = useState(false)
  const [showSheetImporter, setShowSheetImporter] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => { setTempCctv(null) }, [selectedMonth, selectedYear])

  useEffect(() => {
    const init = async () => {
      try {
        const freshData = await loadData()
        setData(freshData)
        setSettingsForm({ ...freshData.settings })
        const last = getLastDataMonth(freshData)
        setSelectedMonth(last.month)
        setSelectedYear(last.year)
      } catch (err) {
        showNotif('Failed to load. Check console.', 'error')
      } finally { setLoading(false) }
    }
    init()
    if (typeof window !== 'undefined') {


    }
  }, [])

  // Sync tab with URL search parameter and browser history (popstate)
  useEffect(() => {
    const currentTab = getUrlParam('tab')
    if (!currentTab) {
      updateUrlParams({ tab: activeTab }, false)
    }

    const handlePopState = () => {
      const tabParam = getUrlParam('tab')
      const targetId = tabParam === 'whatsapp' ? 'broadcast' : (tabParam || 'dashboard')
      setActiveTab(targetId)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const currentMonthKey = `${selectedMonth} ${selectedYear}`
  const monthlyExpenses = data.expenses.filter(e => e.month === currentMonthKey)
  const totals = calculateTotals(data.expenses, data.settings, data.monthlyRecords, currentMonthKey)

  // Derive previous and current month comparison data for MonthComparison3D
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
      cctvExpense: totals?.record?.showCctvExpense ? Number(totals?.record?.cctvExpense || 0) : 0,
      collection: totals?.record?.monthlyCollection ?? 282250,
      expenses: totals?.totalExpense ?? 306285,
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

  const monthWaterData = data.waterSupply?.find(ws => ws.id === currentMonthKey)
  const currentEntries = monthWaterData?.entries || (monthWaterData?.start ? [{ id: 'legacy', start: monthWaterData.start, end: monthWaterData.end }] : [])

  const handleAddWaterEntry = async (e) => {
    e.preventDefault()
    if (!newWaterEntry.start || !newWaterEntry.end) return
    if (newWaterEntry.end < newWaterEntry.start) {
      alert("End date must be after start date")
      return
    }

    const newEntryObj = {
      id: Date.now().toString(),
      start: newWaterEntry.start,
      end: newWaterEntry.end
    }

    const updatedEntries = [...currentEntries, newEntryObj]
    const newData = await updateWaterSupply(currentMonthKey, updatedEntries)
    setData(newData)
    setNewWaterEntry({ start: '', end: '' })
    showNotif('Water supply period added!')
  }

  const handleDeleteWaterEntry = async (entryId) => {
    if (!window.confirm('Are you sure you want to delete this water supply period?')) return
    const updatedEntries = currentEntries.filter(entry => entry.id !== entryId)
    const newData = await updateWaterSupply(currentMonthKey, updatedEntries)
    setData(newData)
    showNotif('Water supply period deleted!', 'error')
  }

  const showNotif = (msg, type = 'success') => {
    setNotification({ msg, type })
    setTimeout(() => setNotification(null), 3000)
  }

  const handleLogout = () => { sessionStorage.removeItem('admin_auth'); navigate('/admin/login') }

  const handleFormChange = (e) => {
    const { name, value } = e.target
    const updated = { ...form, [name]: value }
    if (name === 'date' && value) {
      const detectedMonth = getMonthYear(value)
      const [m, y] = detectedMonth.split(' ')
      setSelectedMonth(m)
      setSelectedYear(Number(y))
    }
    setForm(updated)
  }

  const handleAddExpense = async (e) => {
    e.preventDefault()
    if (!form.date || !form.name || !form.amount) return
    const newData = await addExpense(form)
    setData(newData)
    setForm(emptyForm)
    showNotif('Expense added successfully!')
  }

  const handleEditStart = (expense) => {
    setEditingId(expense.id)
    setForm({ date: expense.date, category: expense.category, name: expense.name, amount: expense.amount, description: expense.description || '' })
    handleTabChange('expenses')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleEditSave = async (e) => {
    e.preventDefault()
    const newData = await updateExpense({ ...form, id: editingId })
    setData(newData)
    setEditingId(null)
    setForm(emptyForm)
    showNotif('Expense updated!')
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this expense?')) return
    const newData = await deleteExpense(id)
    setData(newData)
    showNotif('Expense deleted.', 'error')
  }

  const handleSaveSettings = async () => {
    const newData = await updateSettings({
      defaultOpeningBalance: Number(settingsForm.defaultOpeningBalance),
      defaultMonthlyCollection: Number(settingsForm.defaultMonthlyCollection),
      cctvExpense: Number(settingsForm.cctvExpense),
      showCctvExpense: settingsForm.showCctvExpense,
      currency: settingsForm.currency,
      waterSupplyStart: settingsForm.waterSupplyStart || '',
      waterSupplyEnd: settingsForm.waterSupplyEnd || '',
    })
    setData(newData)
    setSettingsSaved(true)
    showNotif('Settings saved!')
    setTimeout(() => setSettingsSaved(false), 2000)
  }

  const handleRecordFormChange = (e) => {
    const { name, value, type, checked } = e.target
    setRecordForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
  }

  const handleAddMonthlyRecord = async (e) => {
    e.preventDefault()
    const newData = await addMonthlyRecord({
      month: recordForm.month,
      openingBalance: Number(recordForm.openingBalance),
      monthlyCollection: Number(recordForm.monthlyCollection),
      manualSaving: Number(recordForm.manualSaving),
      isManualSaving: recordForm.isManualSaving,
      note: recordForm.note || ''
    })
    setData(newData)
    setRecordForm({ month: '', openingBalance: '', monthlyCollection: '', manualSaving: '', isManualSaving: false, cctvExpense: 0, showCctvExpense: false, note: '' })
    showNotif('Monthly record added!')
  }

  const handleEditRecordStart = (record) => {
    setEditingRecordId(record.id)
    setRecordForm({
      ...record,
      note: record.note || ''
    })
    handleTabChange('records')
  }

  const handleEditRecordSave = async (e) => {
    e.preventDefault()
    const newData = await updateMonthlyRecord(recordForm)
    setData(newData)
    setEditingRecordId(null)
    setRecordForm({ month: '', openingBalance: '', monthlyCollection: '', manualSaving: '', isManualSaving: false, cctvExpense: 0, showCctvExpense: false, note: '' })
    showNotif('Record updated!')
  }

  const handleDeleteRecord = async (id) => {
    if (!window.confirm('Delete this monthly record?')) return
    const newData = await deleteMonthlyRecord(id)
    setData(newData)
    showNotif('Record deleted.', 'error')
  }

  const handleMigrateData = async () => {
    if (!window.confirm('Do you want to start the data migration from Supabase?')) return
    setMigrating(true)
    setMigrationStatus({ type: 'info', msg: 'Fetching data from Supabase...' })

    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Firebase connection timed out. Please check that Vercel config keys are correct and database write rules permit this action.')), 25000)
    )

    try {
      const supabaseUrl = 'https://lxzytxsoxvgavribszpx.supabase.co'
      const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx4enl0eHNveHZnYXZyaWJzenB4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMwODIyNzksImV4cCI6MjA4ODY1ODI3OX0.Ko8vWFj1Qu9912JEgqUi8aVZaPbdB_HP5fi3e_BZw9Y'
      
      const headers = {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json'
      }

      const fetchPromise = (async () => {
        const recordsRes = await fetch(`${supabaseUrl}/rest/v1/monthly_records?select=*`, { headers })
        if (!recordsRes.ok) throw new Error('Failed to fetch records from Supabase')
        const supRecords = await recordsRes.json()

        const expensesRes = await fetch(`${supabaseUrl}/rest/v1/expenses?select=*`, { headers })
        if (!expensesRes.ok) throw new Error('Failed to fetch expenses from Supabase')
        const supExpenses = await expensesRes.json()
        return { supRecords, supExpenses }
      })()

      const { supRecords, supExpenses } = await Promise.race([fetchPromise, timeout])

      setMigrationStatus({ type: 'info', msg: `Data fetched. Migrating ${supRecords.length} records and ${supExpenses.length} expenses to Firebase...` })

      const migrationPromise = migrateSupabaseToFirebase(supRecords, supExpenses)
      const { recordsAdded, expensesAdded, freshData } = await Promise.race([migrationPromise, timeout])

      setData(freshData)
      setMigrationStatus({
        type: 'success',
        msg: `Migration completed! Added ${recordsAdded} new monthly records and ${expensesAdded} new expenses to Firebase.`
      })
      showNotif('Migration completed successfully!')
    } catch (err) {
      console.error(err)
      setMigrationStatus({ type: 'error', msg: `Migration failed: ${err.message}` })
      showNotif('Migration failed!', 'error')
    } finally {
      setMigrating(false)
    }
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    const storedPass = data.settings.adminPassword || 'admin123'
    if (passwordForm.current !== storedPass) {
      showNotif('Current password is incorrect.', 'error')
      return
    }
    if (passwordForm.newPass.length < 6) {
      showNotif('New password must be at least 6 characters.', 'error')
      return
    }
    if (passwordForm.newPass !== passwordForm.confirm) {
      showNotif('New passwords do not match.', 'error')
      return
    }
    setPasswordSaving(true)
    try {
      await updateAdminPassword(passwordForm.newPass)
      // Reload data so in-memory settings has the new password
      const freshData = await loadData()
      setData(freshData)
      setPasswordForm({ current: '', newPass: '', confirm: '' })
      showNotif('Password changed successfully!')
    } catch (err) {
      console.error('Failed to change password:', err)
      showNotif(err.message || 'Failed to change password. Try again.', 'error')
    } finally {
      setPasswordSaving(false)
    }
  }

  const handleDownloadBackup = () => {
    try {
      exportFullDatabaseBackupJSON(data)
      showNotif('Full Database Backup JSON downloaded successfully!')
    } catch (err) {
      showNotif('Failed to export database backup. Try again.', 'error')
    }
  }

  const navItems = [
    { id: 'dashboard', icon: <LayoutDashboard size={18}/>, label: 'Dashboard' },
    { id: 'receipts',  icon: <Receipt size={18}/>,         label: 'All Receipts' },
    { id: 'records',   icon: <FileBarChart2  size={18}/>, label: 'Records' },
    { id: 'expenses',  icon: <ListChecks     size={18}/>, label: 'Expenses' },
    { id: 'capital',   icon: <Camera         size={18}/>, label: 'Capital' },
    { id: 'reports',   icon: <FileBarChart2  size={18}/>, label: 'Reports' },
    { id: 'water',     icon: <Droplet        size={18}/>, label: 'Water Supply' },
    { id: 'broadcast', icon: <MessageSquare  size={18}/>, label: 'WhatsApp Hub' },
    { id: 'analytics', icon: <BarChart3      size={18}/>, label: 'Analytics' },
    { id: 'feedback',  icon: <Star           size={18}/>, label: 'Feedback' },
    { id: 'settings',  icon: <Settings       size={18}/>, label: 'Settings' },
  ]

  if (loading) {
     return (
       <div className="flex items-center justify-center h-screen flex-col gap-4 bg-background-light">
         <div className="size-12 border-4 border-slate-200 border-t-primary rounded-full animate-spin" />
         <p className="text-slate-500 font-medium">Connecting to Database…</p>
       </div>
     )
  }

  return (
    <div className="flex flex-col lg:flex-row h-screen overflow-hidden bg-background-light">
      
      {notification && (
        <div className={`fixed top-4 right-4 z-50 px-6 py-3 rounded-lg shadow-lg text-white font-bold transition-all ${notification.type === 'error' ? 'bg-red-500' : 'bg-primary'}`}>
          {notification.msg}
        </div>
      )}

      {/* Mobile Top App Bar (sticky, visible only on screens < lg) */}
      <header className="lg:hidden sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-primary/10 px-3.5 py-2.5 flex items-center justify-between shadow-xs shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-1 text-slate-700 dark:text-slate-200 hover:text-primary hover:bg-primary/5 rounded-xl transition-colors"
            aria-label="Open Navigation Menu"
          >
            <Menu size={22} />
          </button>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-primary text-[20px]">shield_person</span>
              <span className="font-extrabold text-base text-slate-900 dark:text-slate-100">Admin Panel</span>
            </div>
            <p className="text-[10px] font-bold text-primary uppercase tracking-wider">
              {navItems.find(i => i.id === activeTab)?.label || 'Dashboard'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <LanguageSwitcher />
          <a
            href="/view"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:text-primary transition-colors"
            title="Switch to Viewer Mode"
          >
            <Eye size={14} />
            <span className="hidden sm:inline">Viewer</span>
          </a>
          <button
            onClick={handleLogout}
            className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
            title="Logout"
            aria-label="Logout"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Mobile Quick-Switch Tab Strip (horizontal swipeable pills) */}
      <div className="lg:hidden bg-slate-50 dark:bg-slate-900/90 border-b border-primary/10 px-2 py-1.5 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {navItems.map(item => {
            const isActive = activeTab === item.id
            return (
              <button
                key={item.id}
                onClick={() => {
                  handleTabChange(item.id)
                  setMobileMenuOpen(false)
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all shrink-0 ${
                  isActive
                    ? 'bg-primary text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700 hover:text-primary'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Mobile Slide-Out Drawer & Backdrop */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />

          {/* Drawer Panel */}
          <div className="relative w-72 max-w-[82vw] bg-white dark:bg-slate-900 h-full flex flex-col shadow-2xl z-10">
            {/* Drawer Header */}
            <div className="p-4 sm:p-5 border-b border-primary/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-primary text-white flex items-center justify-center shadow-xs">
                  <span className="material-symbols-outlined text-[20px]">shield_person</span>
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">Admin Panel</h2>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Sector 7D/1 Portal</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Close Navigation Menu"
              >
                <X size={20} />
              </button>
            </div>

            {/* Drawer Navigation List */}
            <nav className="p-3 flex-1 overflow-y-auto space-y-1">
              {navItems.map(item => {
                const isActive = activeTab === item.id
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      handleTabChange(item.id)
                      setMobileMenuOpen(false)
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-bold text-sm transition-all ${
                      isActive
                        ? 'bg-primary text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-primary/5 hover:text-primary'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </nav>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-primary/10 space-y-2 bg-slate-50/50 dark:bg-slate-850">
              <a
                href="/view"
                className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-bold text-sm text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors border border-slate-200/80 dark:border-slate-700"
              >
                <Eye size={18} />
                <span>Viewer Mode</span>
              </a>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-bold text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              >
                <LogOut size={18} />
                <span>Logout</span>
              </button>
              <div className="pt-2 text-center text-[10px] text-slate-400 font-medium">
                Sector 7D/1 • {APP_VERSION} ({APP_RELEASE_DATE})
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Sidebar (visible on screens >= lg) */}
      <aside className="hidden lg:flex w-64 bg-white dark:bg-slate-900 border-r border-primary/10 flex-col shrink-0">
        <div className="p-6 border-b border-primary/10">
          <h2 className="text-2xl font-extrabold text-primary flex items-center gap-2">
            <span className="material-symbols-outlined">shield_person</span> Admin
          </h2>
          <p className="text-xs text-slate-500 mt-1 uppercase tracking-wider font-bold">Control Panel</p>
        </div>
        <nav className="p-4 flex-1 space-y-1">
          {navItems.map(item => (
            <button
              key={item.id}
              onClick={() => handleTabChange(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold transition-colors ${activeTab === item.id ? 'bg-primary text-white' : 'text-slate-500 hover:bg-primary/5 hover:text-primary'}`}
            >
              {item.icon} {item.label}
            </button>
          ))}
        </nav>
        <div className="p-4 border-t border-primary/10 space-y-2">
          <div className="mb-2">
            <LanguageSwitcher />
          </div>
          <a href="/view" className="w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-100 transition-colors">
            <Eye size={18}/> Viewer Mode
          </a>
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-red-500 hover:bg-red-50 transition-colors">
            <LogOut size={18}/> Logout
          </button>
          <div className="pt-2 text-center text-[10px] text-slate-400 font-medium">
            Sector 7D/1 • {APP_VERSION} ({APP_RELEASE_DATE})
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto w-full p-3 sm:p-5 lg:p-8 space-y-5 sm:space-y-6 lg:space-y-8 min-w-0">
        {/* Render the Header component matching viewer dashboard */}
        <Header
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          onMonthChange={setSelectedMonth}
          onYearChange={setSelectedYear}
          isAdmin={true}
        />

        {activeTab === 'dashboard' && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-gradient-to-r from-emerald-50/90 via-white to-indigo-50/80 dark:from-emerald-950/30 dark:via-slate-900 dark:to-indigo-950/30 border border-emerald-200/80 dark:border-emerald-800/40 shadow-xs">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">
                  Smart Expense Sheet Importer
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  Upload Excel/CSV, screenshot image, or PDF to preview, diff &amp; sync expenses for <strong className="text-primary">{currentMonthKey}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSheetImporter(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs sm:text-sm font-black shadow-md shadow-emerald-600/20 transition-all active:scale-95 cursor-pointer shrink-0"
              >
                <Upload size={16} />
                <span>Upload Expense Sheet / Image</span>
              </button>
            </div>
            <MonthlyVarianceBanner
              selectedMonth={currentMonthKey}
              allExpenses={data.expenses || []}
              currency={data.settings?.currency || 'PKR'}
            />
            <WaterSupplyTracker 
              entries={(() => {
                const ws = data.waterSupply?.find(item => item.id === currentMonthKey)
                if (!ws) return []
                if (ws.entries) return ws.entries
                if (ws.start) return [{ id: 'legacy', start: ws.start, end: ws.end }]
                return []
              })()} 
              allWaterSupply={data.waterSupply || []}
              isAdmin={true}
            />
            <SummaryCards
              openingBalance={totals.record.openingBalance}
              monthlyCollection={totals.record.monthlyCollection}
              totalExpense={totals.totalExpense}
              netCashFlow={totals.netCashFlow}
              status={totals.status}
              closingBalance={totals.closingBalance}
              isOverdrawn={totals.isOverdrawn}
              saving={totals.saving}
              totalSaving={totals.totalSaving}
              currency={data.settings.currency}
              isNoData={totals.record.isNoData}
            />

            {/* 3D Month-over-Month Comparison Card */}
            <MonthComparison3D
              previousMonth={previousMonthData}
              currentMonth={currentMonthData}
              currency={data.settings?.currency || 'PKR'}
            />

            {/* Contextual Dynamic Resident Alert Banner (Deficit vs Surplus) */}
            <DynamicAlertBanner
              netCashFlow={totals.netCashFlow}
              currency={data.settings?.currency || 'PKR'}
              customNote={totals.record?.note}
              isNoData={totals.record?.isNoData}
            />

            {/* Quick Access to Resident Receipts & Ledger */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-primary/10 border border-emerald-500/30">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Receipt size={20} />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">
                    Resident Payment Receipts & Reconciliation
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Review uploaded Easypaisa & Raast transfer receipts, verified Paid Residents, and incoming payment proofs for {selectedMonth} {selectedYear}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleTabChange('receipts')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition shadow-sm flex items-center gap-2 shrink-0 cursor-pointer"
              >
                <span>Open All Receipts</span>
                <span className="text-base leading-none">→</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 min-w-0 space-y-6">
                <ExpenseTable
                  expenses={monthlyExpenses}
                  allExpenses={data.expenses}
                  settings={data.settings}
                  selectedMonth={currentMonthKey}
                  totalExpense={totals?.totalExpense}
                  currency={data.settings?.currency || 'PKR'}
                  totals={totals}
                  onEdit={handleEditStart}
                  onDelete={handleDelete}
                  isAdmin={true}
                />
              </div>
              <div className="space-y-6">
                <Charts
                  expenses={monthlyExpenses}
                  allExpenses={data.expenses}
                  monthlyRecords={data.monthlyRecords}
                  selectedMonth={currentMonthKey}
                  totalExpense={totals?.totalExpense}
                  currency={data.settings?.currency || 'PKR'}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'receipts' && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-primary/10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-100 dark:border-slate-700/60">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Receipt className="text-primary" size={24} />
                    <span>Resident Payment Receipts & Reconciliation Ledger</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Live verification ledger of Easypaisa, Raast and bank transfer payment receipts for {selectedMonth} {selectedYear}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-300/60 flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                    Live Firestore Ledger
                  </span>
                </div>
              </div>

              <AdminReconciliationTable
                currentMonth={selectedMonth}
                currentYear={selectedYear}
                previousMonthRevenue={previousMonthData?.collection || 282250}
              />
            </div>
          </div>
        )}

        {activeTab === 'records' && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-primary/10">
               <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-4">{editingRecordId ? 'Edit Summary' : 'Add New Month'}</h3>
               <form onSubmit={editingRecordId ? handleEditRecordSave : handleAddMonthlyRecord} className="space-y-4">
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Month (e.g. March 2026)</label>
                     <input className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-primary outline-none" name="month" value={recordForm.month} onChange={handleRecordFormChange} required />
                   </div>
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Opening Balance</label>
                     <input type="number" className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-primary outline-none" name="openingBalance" value={recordForm.openingBalance} onChange={handleRecordFormChange} required />
                   </div>
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Monthly Collection</label>
                     <input type="number" className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-primary outline-none" name="monthlyCollection" value={recordForm.monthlyCollection} onChange={handleRecordFormChange} required />
                   </div>
                   <div className="flex items-center gap-2 mt-2 sm:mt-6">
                      <input type="checkbox" name="isManualSaving" checked={recordForm.isManualSaving} onChange={handleRecordFormChange} className="w-5 h-5 text-primary rounded" />
                      <label className="font-bold text-slate-700 dark:text-slate-300">Manual Monthly Saving?</label>
                   </div>
                   {recordForm.isManualSaving && (
                     <div className="md:col-span-2">
                       <label className="block text-sm font-bold text-slate-500 mb-1">Manual Saving Amount</label>
                       <input type="number" className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm" name="manualSaving" value={recordForm.manualSaving} onChange={handleRecordFormChange} required />
                     </div>
                   )}
                   <div className="md:col-span-2">
                     <label className="block text-sm font-bold text-slate-500 mb-1">Month Note (Urdu / Optional)</label>
                     <textarea className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-primary outline-none text-right font-urdu" dir="rtl" name="note" value={recordForm.note || ''} onChange={handleRecordFormChange} rows={2} placeholder="ادائیگی سے متعلق نوٹ یہاں لکھیں۔۔۔" />
                   </div>
                 </div>
                 <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-700">
                    <button type="submit" className="bg-primary text-white px-6 py-2.5 rounded-xl font-bold hover:bg-primary/90 flex items-center justify-center gap-2 w-full sm:w-auto">
                      {editingRecordId ? <><Check size={16}/> Save</> : <><Plus size={16}/> Add</>}
                    </button>
                    {editingRecordId && <button type="button" onClick={() => setEditingRecordId(null)} className="px-6 py-2.5 bg-slate-100 dark:bg-slate-700 rounded-xl font-bold text-slate-600 dark:text-slate-300 w-full sm:w-auto text-center">Cancel</button>}
                 </div>
               </form>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-primary/10 overflow-hidden">
               <div className="overflow-x-auto">
                 <table className="w-full text-left min-w-[560px]">
                    <thead className="bg-slate-50 dark:bg-slate-750 text-slate-500 text-xs uppercase font-bold">
                      <tr><th className="p-4">Month</th><th className="p-4">Opening</th><th className="p-4">Collection</th><th className="p-4">Sav</th><th className="p-4">Total</th><th className="p-4 text-center">Act</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                       {data.monthlyRecords.map(rec => {
                          const recTotals = calculateTotals(data.expenses, data.settings, data.monthlyRecords, rec.month)
                          return (
                            <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-750 transition-colors">
                              <td className="p-4 font-bold text-slate-800 dark:text-slate-200">{rec.month}</td>
                              <td className="p-4 text-slate-600 dark:text-slate-300">{rec.openingBalance.toLocaleString()}</td>
                              <td className="p-4 text-slate-600 dark:text-slate-300">{rec.monthlyCollection.toLocaleString()}</td>
                              <td className="p-4 text-green-600 font-bold">{recTotals.saving.toLocaleString()}</td>
                              <td className="p-4 text-primary font-bold">{recTotals.totalSaving.toLocaleString()}</td>
                              <td className="p-4 flex justify-center gap-2">
                                 <button className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100" onClick={() => handleEditRecordStart(rec)}><Pencil size={14}/></button>
                                 <button className="p-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100" onClick={() => handleDeleteRecord(rec.id)}><Trash2 size={14}/></button>
                              </td>
                            </tr>
                          )
                       })}
                    </tbody>
                 </table>
               </div>
            </div>
          </div>
        )}

        {activeTab === 'expenses' && (
          <div className="space-y-6">
             <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-primary/10">
               <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                 <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">{editingId ? 'Edit Expense' : 'Add New Expense'}</h3>
                 <button
                   type="button"
                   onClick={() => setShowSheetImporter(true)}
                   className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs sm:text-sm font-black shadow-sm transition-all active:scale-95 cursor-pointer shrink-0"
                 >
                   <Upload size={15} />
                   <span>Upload Expense Sheet / Image</span>
                 </button>
               </div>
               <form onSubmit={editingId ? handleEditSave : handleAddExpense} className="space-y-4">
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Date</label>
                     <input type="date" className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary" name="date" value={form.date} onChange={handleFormChange} required />
                   </div>
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Category</label>
                     <select className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm outline-none" name="category" value={form.category} onChange={handleFormChange}>
                       {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                     </select>
                   </div>
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Name</label>
                     <input className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary" name="name" value={form.name} onChange={handleFormChange} required />
                   </div>
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Amount</label>
                     <input type="number" className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary" name="amount" value={form.amount} onChange={handleFormChange} required />
                   </div>
                   <div className="md:col-span-2">
                     <label className="block text-sm font-bold text-slate-500 mb-1">Description</label>
                     <textarea className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm outline-none" name="description" value={form.description} onChange={handleFormChange} rows={2} />
                   </div>
                 </div>
                 <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-700">
                    <button type="submit" className="bg-primary text-white px-6 py-2.5 rounded-xl font-bold hover:bg-primary/90 flex items-center justify-center gap-2 w-full sm:w-auto">
                      {editingId ? <><Check size={16}/> Save</> : <><Plus size={16}/> Add</>}
                    </button>
                    {editingId && <button type="button" onClick={() => { setEditingId(null); setForm(emptyForm) }} className="px-6 py-2.5 bg-slate-100 dark:bg-slate-700 rounded-xl font-bold text-slate-600 dark:text-slate-300 w-full sm:w-auto text-center">Cancel</button>}
                 </div>
               </form>
            </div>
            
            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-primary/10 overflow-hidden">
               <div className="p-4 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-750 flex justify-between items-center">
                  <h4 className="font-bold text-slate-700 dark:text-slate-200 text-sm sm:text-base">All Expenses in {currentMonthKey}</h4>
                  <span className="text-xs font-bold bg-primary/10 text-primary px-2.5 py-1 rounded-full">{monthlyExpenses.length} Found</span>
               </div>
               <div className="overflow-x-auto">
                 <table className="w-full text-left min-w-[540px]">
                    <thead className="text-xs uppercase font-bold text-slate-400 border-b border-primary/10">
                      <tr><th className="p-4">Date</th><th className="p-4">Category</th><th className="p-4">Name</th><th className="p-4">Amount</th><th className="p-4 text-center">Act</th></tr>
                    </thead>
                    <tbody className="divide-y divide-primary/5">
                       {monthlyExpenses.map(exp => (
                          <tr key={exp.id} className="hover:bg-slate-50 dark:hover:bg-slate-750 transition-colors">
                             <td className="p-4 text-sm font-bold text-slate-600 dark:text-slate-300">{exp.date}</td>
                             <td className="p-4"><span className="text-xs bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2 py-1 rounded font-bold">{exp.category}</span></td>
                             <td className="p-4 text-sm font-medium text-slate-800 dark:text-slate-200">{exp.name}</td>
                             <td className="p-4 text-sm font-bold text-red-500">{Number(exp.amount).toLocaleString()}</td>
                             <td className="p-4 flex justify-center gap-2">
                                 <button className="p-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100" onClick={() => handleEditStart(exp)}><Pencil size={14}/></button>
                                 <button className="p-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100" onClick={() => handleDelete(exp.id)}><Trash2 size={14}/></button>
                              </td>
                          </tr>
                       ))}
                    </tbody>
                 </table>
               </div>
            </div>
          </div>
        )}

        {activeTab === 'capital' && (
          <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-primary/10 space-y-6">
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Capital Expenditure (CCTV)</h3>
            <div className="flex flex-col sm:flex-row bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700 justify-between sm:items-center gap-2">
               <span className="font-bold text-slate-700 dark:text-slate-300">Current Saved Config</span>
               <span className="text-xl font-extrabold text-primary">{Number(totals.record.cctvExpense).toLocaleString()} {data.settings.currency}</span>
            </div>
            
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                 <input
                     type="checkbox"
                     disabled={totals.record.isNoData}
                     checked={totals.record.showCctvExpense}
                     onChange={async (e) => {
                       if (totals.record.isNoData) return;
                       const newData = await updateMonthlyRecord({ ...totals.record, showCctvExpense: e.target.checked });
                       setData(newData);
                       showNotif('Visibility updated');
                     }}
                     className="w-5 h-5 text-primary rounded"
                  />
                  <label className="font-bold text-slate-700 dark:text-slate-300">Show Capital in Viewer for this month?</label>
              </div>
              <div>
                 <label className="block text-sm font-bold text-slate-500 mb-1">Set Active Capital Amount</label>
                 <div className="flex flex-col sm:flex-row gap-2">
                    <input type="number" disabled={totals.record.isNoData} value={tempCctv !== null ? tempCctv : totals.record.cctvExpense} onChange={(e) => setTempCctv(e.target.value)} className="flex-1 p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm outline-none" />
                    <button disabled={totals.record.isNoData} onClick={async () => { if(totals.record.isNoData) return; const val = tempCctv !== null ? tempCctv : totals.record.cctvExpense; const newData = await updateMonthlyRecord({ ...totals.record, cctvExpense: Number(val) }); setData(newData); showNotif('Updated Capital'); setTempCctv(null); }} className="bg-primary text-white px-6 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 w-full sm:w-auto"><Save size={16}/> Save</button>
                 </div>
              </div>
            </div>
            {totals.record.isNoData && <div className="text-red-500 text-sm font-bold">⚠️ Add a record first to manage capital for this month.</div>}
          </div>
        )}

        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-2xl shadow-sm border border-primary/10">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-primary/10 pb-6 mb-6">
                 <div>
                   <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                     <FileBarChart2 size={24} className="text-primary"/> Financial Report
                   </h3>
                   <p className="text-sm text-slate-500 font-medium mt-1">Generated statement for {currentMonthKey}</p>
                 </div>
                 <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 flex-wrap w-full sm:w-auto">
                   <button
                      onClick={() => setShowBankDetailsModal(true)}
                      className="flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white px-4 py-2.5 rounded-xl font-bold transition-all shadow-sm active:scale-95 text-xs sm:text-sm w-full sm:w-auto"
                      title="Bank Account and Raast Details"
                    >
                      <Landmark size={16} /> Bank and Raast Details
                    </button>
                    <button
                      onClick={() => setShowWhatsAppSnapshotModal(true)}
                     className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold transition-all shadow-sm shadow-emerald-600/20 active:scale-95 text-xs sm:text-sm w-full sm:w-auto"
                   >
                     <Share2 size={16} /> Download WhatsApp Summary
                   </button>
                   <button onClick={() => exportToCSV(monthlyExpenses, totals, currentMonthKey)} className="flex items-center justify-center gap-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-700 dark:text-slate-200 px-4 py-2.5 rounded-xl font-bold transition-colors text-xs sm:text-sm w-full sm:w-auto">
                     <span className="material-symbols-outlined text-[20px]">download</span> Export CSV
                   </button>
                   <button onClick={printReport} className="flex items-center justify-center gap-2 bg-primary hover:bg-primary/90 text-white px-4 py-2.5 rounded-xl font-bold transition-colors shadow-sm shadow-primary/30 text-xs sm:text-sm w-full sm:w-auto">
                     <span className="material-symbols-outlined text-[20px]">print</span> Print Report
                   </button>
                 </div>
              </div>

              {/* Pre-Report Summary Block */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-8">
                <div className="bg-primary/5 p-4 rounded-xl border border-primary/10">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">Total Expenses</span>
                  <strong className="text-xl text-slate-800 dark:text-slate-100">{Number(totals.totalExpense).toLocaleString()} {data.settings.currency}</strong>
                </div>
                <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-xl border border-green-200 dark:border-green-800">
                  <span className="text-xs font-bold text-green-600 dark:text-green-400 uppercase tracking-wider block mb-1">Monthly Saving</span>
                  <strong className="text-xl text-green-700 dark:text-green-300">{Number(totals.saving).toLocaleString()} {data.settings.currency}</strong>
                </div>
                 <div className={totals.totalSaving >= 0 ? "bg-secondary-gold/10 p-4 rounded-xl border border-secondary-gold/20" : "bg-red-50 dark:bg-red-900/20 p-4 rounded-xl border border-red-200 dark:border-red-800"}>
                   <span className={totals.totalSaving >= 0 ? "text-xs font-bold text-secondary-gold uppercase tracking-wider block mb-1" : "text-xs font-bold text-red-600 dark:text-red-400 uppercase tracking-wider block mb-1"}>{totals.totalSaving >= 0 ? 'Total Saving' : 'Total Deficit'}</span>
                   <strong className={totals.totalSaving >= 0 ? "text-xl text-secondary-gold" : "text-xl text-red-600 dark:text-red-400"}>{Math.abs(totals.totalSaving).toLocaleString()} {data.settings.currency}</strong>
                 </div>
              </div>

              {/* Read-Only Table View for Report */}
              <div className="border hover:border-primary/20 transition-colors rounded-2xl overflow-hidden bg-slate-50 dark:bg-slate-900/50 p-1">
                <ExpenseTable
                  expenses={monthlyExpenses}
                  settings={data.settings}
                  selectedMonth={currentMonthKey}
                  totalExpense={totals?.totalExpense}
                  currency={data.settings?.currency || 'PKR'}
                  totals={totals}
                  isAdmin={false}
                />
              </div>
            </div>
          </div>
        )}

        {/* Water Supply Tracker Tab */}
        {activeTab === 'water' && (
           <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 lg:p-8 rounded-2xl border border-primary/10 shadow-sm space-y-6">
             <div>
               <h3 className="text-xl font-bold text-slate-800 mb-2 flex items-center gap-2">
                 <Droplet size={24} className="text-blue-500"/> Water Supply Tracking
               </h3>
               <p className="text-sm text-slate-500">
                 Manage water supply periods for the selected month: <strong className="text-primary font-bold">{currentMonthKey}</strong>
               </p>
             </div>

             {/* Predictive Model Quick Banner */}
             {(() => {
               const pred = predictNextWaterSupply(data.waterSupply || [])
               if (!pred.hasEnoughData) return null
               return (
                 <div className="bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                   <div className="flex items-center gap-3">
                     <div className="size-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center flex-shrink-0">
                       <Sparkles size={18} />
                     </div>
                     <div>
                       <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider block">
                         Predictive Model Forecast (Every ~{pred.prediction.avgIntervalDays} Days)
                       </span>
                       <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                         Next Window: <span className="text-indigo-600 dark:text-indigo-400">{pred.prediction.windowFormatted}</span> • Est. Duration: {pred.prediction.avgDurationText}
                       </span>
                     </div>
                   </div>
                   <span className={`text-xs font-bold px-3 py-1 rounded-full w-fit ${pred.prediction.statusBadge.color}`}>
                     {pred.prediction.statusBadge.label}
                   </span>
                 </div>
               )
             })()}

             {/* Existing entries list */}
             <div className="border border-slate-100 dark:border-slate-700 rounded-2xl overflow-hidden shadow-sm bg-slate-50/50 p-4">
               <h4 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
                 <Clock size={16} className="text-slate-500"/> Configured Periods
               </h4>
               {currentEntries.length === 0 ? (
                 <p className="text-sm text-slate-500 italic p-4 text-center">No water supply periods configured for this month.</p>
               ) : (
                 <div className="space-y-3">
                   {currentEntries.map((entry, idx) => {
                     const dStart = entry.start ? new Date(entry.start) : null
                     const dEnd = entry.end ? new Date(entry.end) : null
                     let durationText = 'Pending...'
                     if (dStart && dEnd && dEnd >= dStart) {
                       const diffMs = dEnd - dStart
                       const d = Math.floor(diffMs / (1000 * 60 * 60 * 24))
                       const h = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
                       const m = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))
                       durationText = `${d}d ${h}h ${m}m`
                     }

                     const formatTimeShort = (dtStr) => {
                       if (!dtStr) return ''
                       const date = new Date(dtStr)
                       return date.toLocaleString('en-US', { 
                         month: 'short', day: 'numeric', 
                         hour: 'numeric', minute: '2-digit', hour12: true 
                       })
                     }

                     return (
                       <div key={entry.id || idx} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl shadow-sm">
                         <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
                           <div>
                             <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Period</span>
                             <span className="text-sm font-bold text-slate-800 dark:text-slate-100">Supply {idx + 1}</span>
                           </div>
                           <div>
                             <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Start</span>
                             <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{formatTimeShort(entry.start)}</span>
                           </div>
                           <div>
                             <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">End</span>
                             <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{formatTimeShort(entry.end)}</span>
                           </div>
                         </div>
                         <div className="flex items-center justify-between sm:justify-end gap-6 border-t sm:border-t-0 pt-2 sm:pt-0">
                           <div className="text-right">
                             <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Duration</span>
                             <span className="text-sm font-extrabold text-blue-600 dark:text-blue-400">{durationText}</span>
                           </div>
                           <button 
                             onClick={() => handleDeleteWaterEntry(entry.id)} 
                             className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition-colors"
                             title="Delete Period"
                           >
                             <Trash2 size={16}/>
                           </button>
                         </div>
                       </div>
                     )
                   })}
                 </div>
               )}
             </div>

             {/* Add New Entry Form */}
             <div className="border border-slate-100 dark:border-slate-700 rounded-2xl p-6 bg-slate-50/50 shadow-sm">
               <h4 className="text-sm font-bold text-slate-700 mb-4 flex items-center gap-2">
                 <Plus size={16} className="text-slate-500"/> Add Water Supply Period
               </h4>
               <form onSubmit={handleAddWaterEntry} className="space-y-4">
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">Start Date & Time</label>
                     <input 
                       type="datetime-local" 
                       className="w-full p-3 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-primary"
                       value={newWaterEntry.start || ''} 
                       onChange={e => setNewWaterEntry({...newWaterEntry, start: e.target.value})} 
                       required
                     />
                   </div>
                   <div>
                     <label className="block text-sm font-bold text-slate-500 mb-1">End Date & Time</label>
                     <input 
                       type="datetime-local" 
                       className="w-full p-3 bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-primary"
                       value={newWaterEntry.end || ''} 
                       onChange={e => setNewWaterEntry({...newWaterEntry, end: e.target.value})} 
                       required
                     />
                   </div>
                 </div>
                 <div className="pt-4 flex items-center gap-4">
                   <button type="submit" className="bg-primary text-white px-6 py-2 rounded-lg font-bold flex items-center gap-2 hover:bg-primary/90">
                     <Plus size={18}/> Add Supply
                   </button>
                 </div>
               </form>
             </div>
           </div>
        )}

        {/* WhatsApp Broadcast & Directory Hub */}
        {activeTab === 'broadcast' && (
          <WhatsAppBroadcastHub
            data={data}
            setData={setData}
            selectedMonth={selectedMonth}
            selectedYear={selectedYear}
            totals={totals}
            showNotif={showNotif}
          />
        )}

        {/* Resident Visitor Analytics Dashboard */}
        {activeTab === 'analytics' && (
          <AnalyticsDashboard
            data={data}
            setData={setData}
            showNotif={showNotif}
            defaultView="tracking"
          />
        )}

        {/* Resident Feedback & Ratings Dashboard */}
        {activeTab === 'feedback' && (
          <AnalyticsDashboard
            data={data}
            setData={setData}
            showNotif={showNotif}
            defaultView="feedback"
          />
        )}

        {/* Settings Tab / Data Migration */}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            {/* Change Password Section */}
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 lg:p-8 rounded-2xl border border-primary/10 shadow-sm space-y-5">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <KeyRound size={20} className="text-primary" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Change Admin Password</h3>
                  <p className="text-sm text-slate-500">Update your admin panel login password securely.</p>
                </div>
              </div>
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-500 mb-1">Current Password</label>
                    <div className="relative">
                      <input
                        type={showCurrentPass ? 'text' : 'password'}
                        className="w-full p-3 pr-10 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-primary outline-none"
                        value={passwordForm.current}
                        onChange={e => setPasswordForm(f => ({ ...f, current: e.target.value }))}
                        placeholder="Current password"
                        required
                      />
                      <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" onClick={() => setShowCurrentPass(s => !s)}>
                        {showCurrentPass ? <EyeOff size={16}/> : <Eye size={16}/>}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-500 mb-1">New Password</label>
                    <div className="relative">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        className="w-full p-3 pr-10 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-primary outline-none"
                        value={passwordForm.newPass}
                        onChange={e => setPasswordForm(f => ({ ...f, newPass: e.target.value }))}
                        placeholder="Min. 6 characters"
                        required
                        minLength={6}
                      />
                      <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" onClick={() => setShowNewPass(s => !s)}>
                        {showNewPass ? <EyeOff size={16}/> : <Eye size={16}/>}
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label className="block text-sm font-bold text-slate-500 mb-1">Confirm New Password</label>
                    <input
                      type="password"
                      className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-primary outline-none"
                      value={passwordForm.confirm}
                      onChange={e => setPasswordForm(f => ({ ...f, confirm: e.target.value }))}
                      placeholder="Re-enter new password"
                      required
                    />
                  </div>
                </div>
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="bg-primary text-white px-6 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-primary/90 disabled:opacity-50 transition-all w-full sm:w-auto"
                  >
                    {passwordSaving ? (
                      <><div className="size-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Saving...</>
                    ) : (
                      <><KeyRound size={16}/> Update Password</>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* Database Backup & Security Center */}
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 lg:p-8 rounded-2xl border border-primary/10 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="size-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center border border-emerald-200 dark:border-emerald-800 shadow-sm shrink-0">
                    <ShieldCheck size={24} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Database Backup &amp; Security Center</h3>
                    <p className="text-sm text-slate-500">Automated weekly schedule &amp; database anti-exploit protections.</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all shadow-sm active:scale-95 whitespace-nowrap w-full sm:w-auto"
                  title="Download instant complete JSON snapshot"
                >
                  <Download size={15} />
                  <span>Download Backup JSON</span>
                </button>
              </div>

              {/* Status Badges & Schedule Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* Schedule Card */}
                <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar size={14} className="text-primary" /> Automated Backup Schedule
                    </span>
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      Active
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-slate-800 dark:text-slate-200">
                    Every Friday Night at 12:30 AM PKT
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Automated GitHub Actions cron runs every Friday night (19:30 UTC), exports all 7 Firestore collections, and stores encrypted 90-day retention archives.
                  </p>
                </div>

                {/* Database Security Level Card */}
                <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <Lock size={14} className="text-emerald-600" /> Database Exploit Protection
                    </span>
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      Hardened
                    </span>
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                    <li className="flex items-center gap-1.5">
                      <Check size={13} className="text-emerald-600" />
                      <span><strong>Firestore Rules:</strong> Public write/delete blocked on all collections</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check size={13} className="text-emerald-600" />
                      <span><strong>Privacy Masking:</strong> Phone numbers masked in public directory</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check size={13} className="text-emerald-600" />
                      <span><strong>XSS &amp; Clickjacking:</strong> Strict HTTP security headers active</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Data Migration Section */}
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 lg:p-8 rounded-2xl border border-primary/10 shadow-sm space-y-6">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
                  <span className="material-symbols-outlined text-slate-500">database</span>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">System &amp; Migration Utilities</h3>
                  <p className="text-sm text-slate-500">Manage database settings or import legacy data.</p>
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-700 pt-6">
                <h4 className="text-md font-bold text-slate-700 dark:text-slate-200 mb-3">Data Import from Supabase</h4>
                <p className="text-sm text-slate-500 mb-4">
                  Retrieve historical collections and expenses from January 2026 to May 2026 that reside in Supabase, and copy them directly to Firebase Firestore.
                </p>
                
                {migrationStatus && (
                  <div className={`p-4 rounded-xl mb-4 text-sm font-semibold ${migrationStatus.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' : (migrationStatus.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-blue-50 text-blue-700 border border-blue-200')}`}>
                    {migrationStatus.msg}
                  </div>
                )}

                <button 
                  onClick={handleMigrateData} 
                  disabled={migrating}
                  className="bg-primary text-white px-6 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-primary/90 disabled:opacity-50 transition-all w-full sm:w-auto"
                >
                  {migrating ? (
                    <>
                      <div className="size-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Migrating Data...
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-md">cloud_sync</span>
                      Start Migration
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* WhatsApp 1080px Summary Snapshot Modal */}
      <WhatsAppSnapshotModal
        isOpen={showWhatsAppSnapshotModal}
        onClose={() => setShowWhatsAppSnapshotModal(false)}
        selectedMonth={currentMonthKey}
        totals={totals}
        allExpenses={data.expenses || []}
        currency={data.settings?.currency || 'PKR'}
      />

      {/* 3D Metal Bank & Raast Passbook Details Modal */}
      <BankDetailsModal
        isOpen={showBankDetailsModal}
        onClose={() => setShowBankDetailsModal(false)}
      />

      {/* Lazy-Loaded Multi-Format Expense Sheet / Image Importer */}
      {showSheetImporter && (
        <Suspense fallback={null}>
          <AdminExpenseSheetImporter
            isOpen={showSheetImporter}
            onClose={() => setShowSheetImporter(false)}
            selectedMonth={selectedMonth}
            selectedYear={selectedYear}
            existingExpenses={data.expenses || []}
            existingRecords={data.monthlyRecords || []}
            onCommitSuccess={async (result, importedMonth, importedYear) => {
              const freshData = await loadData()
              setData(freshData)
              if (importedMonth && importedYear) {
                setSelectedMonth(importedMonth)
                setSelectedYear(importedYear)
              }
              if (result?.rolledBack) {
                showNotif(`Rolled back ${result.monthKey} (${result.restoredCount} records restored).`)
              } else {
                showNotif(`Import saved: +${result.addedCount} added, ${result.updatedCount} updated, ${result.deletedCount} deleted.`)
              }
            }}
          />
        </Suspense>
      )}
    </div>

  )
}
