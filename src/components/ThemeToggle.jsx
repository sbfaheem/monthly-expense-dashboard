import React from 'react'
import { Sun, Moon } from 'lucide-react'
import { useTheme } from '../context/themeCore'
import { useLanguage } from '../context/LanguageContext'

export function ThemeToggle({ className = '' }) {
  const { toggleTheme, isDark } = useTheme()
  const { lang } = useLanguage()
  const isUrdu = lang === 'ur'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      title={
        isDark
          ? (isUrdu ? 'لائٹ موڈ آن کریں' : 'Switch to Light Mode')
          : (isUrdu ? 'ڈارک موڈ آن کریں' : 'Switch to Dark Mode')
      }
      className={`inline-flex items-center justify-center size-8 sm:size-9 rounded-full border transition-all duration-300 cursor-pointer shadow-xs select-none active:scale-95 ${
        isDark
          ? 'bg-slate-800/90 hover:bg-slate-700/90 text-amber-400 border-slate-700/80 shadow-[0_0_12px_-2px_rgba(251,191,36,0.3)]'
          : 'bg-white/90 hover:bg-slate-100/90 text-slate-700 border-slate-200/90 hover:text-slate-900'
      } ${className}`}
    >
      {isDark ? (
        <Sun size={17} className="transition-transform duration-300 hover:rotate-45" />
      ) : (
        <Moon size={16} className="transition-transform duration-300 hover:-rotate-12 text-indigo-600" />
      )}
    </button>
  )
}

export default ThemeToggle
