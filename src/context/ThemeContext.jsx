import React, { useState, useEffect } from 'react'
import { ThemeContext } from './themeCore'

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('dashboard_theme')
      if (saved === 'dark' || saved === 'light') return saved
    }
    // Default to 'light' per specification
    return 'light'
  })

  useEffect(() => {
    if (typeof window === 'undefined') return

    // Apply class to document root for Tailwind dark mode
    if (theme === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }

    // Persist to localStorage
    try {
      localStorage.setItem('dashboard_theme', theme)
    } catch {
      // Storage unavailable or quota exceeded
    }

    // Dynamically update <meta name="theme-color"> in document.head
    let metaTag = document.querySelector('meta[name="theme-color"]')
    if (!metaTag) {
      metaTag = document.createElement('meta')
      metaTag.name = 'theme-color'
      document.head.appendChild(metaTag)
    }
    metaTag.setAttribute('content', theme === 'dark' ? '#060913' : '#f8fafc')
  }, [theme])

  const setTheme = (nextTheme) => {
    if (nextTheme === 'light' || nextTheme === 'dark') {
      setThemeState(nextTheme)
    }
  }

  const toggleTheme = () => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }

  return (
    <ThemeContext.Provider value={{ theme, isDark: theme === 'dark', toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export default ThemeProvider
