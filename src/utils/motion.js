import { useEffect } from 'react'
import gsap from 'gsap'

/**
 * Check if the user has requested reduced motion.
 */
export const isReducedMotion = () => {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * useStaggerReveal:
 * Stagger-reveals dashboard cards and rows smoothly.
 * (opacity: 0 -> 1, y: 16 -> 0, duration: 0.45, stagger: 0.05, ease: 'power3.out')
 */
export function useStaggerReveal(containerRef, selector = '.glass-card', deps = []) {
  useEffect(() => {
    if (!containerRef?.current) return

    const elements = containerRef.current.querySelectorAll(selector)
    if (!elements || elements.length === 0) return

    if (isReducedMotion()) {
      gsap.set(elements, { opacity: 1, y: 0 })
      return
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        elements,
        { opacity: 0, y: 16 },
        {
          opacity: 1,
          y: 0,
          duration: 0.45,
          stagger: 0.05,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        }
      )
    }, containerRef)

    return () => ctx.revert()
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * animateSidebarFold:
 * Smoothly animates sidebar width between 256px and 76px.
 * (duration: 0.35, ease: 'power3.inOut')
 */
export function animateSidebarFold(sidebarEl, isCollapsed, onComplete) {
  if (!sidebarEl) return null

  const targetWidth = isCollapsed ? 76 : 256
  const labelEls = sidebarEl.querySelectorAll('.sidebar-label')

  if (isReducedMotion()) {
    gsap.set(sidebarEl, { width: targetWidth })
    if (labelEls.length > 0) {
      gsap.set(labelEls, {
        opacity: isCollapsed ? 0 : 1,
        display: isCollapsed ? 'none' : 'inline',
      })
    }
    if (onComplete) onComplete()
    return null
  }

  const tl = gsap.timeline({ onComplete })

  if (isCollapsed) {
    // Fade out labels first, then shrink width
    if (labelEls.length > 0) {
      tl.to(labelEls, {
        opacity: 0,
        duration: 0.15,
        ease: 'power2.in',
        onComplete: () => {
          gsap.set(labelEls, { display: 'none' })
        },
      })
    }
    tl.to(
      sidebarEl,
      {
        width: 76,
        duration: 0.35,
        ease: 'power3.inOut',
      },
      '-=0.05'
    )
  } else {
    // Expand width first, then fade in labels
    tl.to(sidebarEl, {
      width: 256,
      duration: 0.35,
      ease: 'power3.inOut',
    })
    if (labelEls.length > 0) {
      tl.set(labelEls, { display: 'inline', opacity: 0 })
      tl.to(
        labelEls,
        {
          opacity: 1,
          duration: 0.2,
          ease: 'power2.out',
        },
        '-=0.1'
      )
    }
  }

  return tl
}

/**
 * animateActivePill:
 * Glides the active highlight pill smoothly between sidebar links.
 */
export function animateActivePill(pillEl, targetBtnEl) {
  if (!pillEl || !targetBtnEl) return null

  const targetY = targetBtnEl.offsetTop
  const targetH = targetBtnEl.offsetHeight

  if (isReducedMotion()) {
    gsap.set(pillEl, { y: targetY, height: targetH, opacity: 1 })
    return null
  }

  return gsap.to(pillEl, {
    y: targetY,
    height: targetH,
    opacity: 1,
    duration: 0.3,
    ease: 'power2.out',
  })
}

/**
 * animateNumberCounter:
 * Smoothly counts up PKR KPI values when switching months.
 */
export function animateNumberCounter(
  el,
  targetValue,
  { duration = 0.7, prefix = '', suffix = '', formatter = (n) => Number(n).toLocaleString('en-PK') } = {}
) {
  if (!el) return null
  const numTarget = Number(targetValue) || 0

  if (isReducedMotion()) {
    el.textContent = `${prefix}${formatter(numTarget)}${suffix}`
    return null
  }

  // Parse existing number if present
  const currentText = el.textContent.replace(/[^0-9.-]/g, '')
  const startValue = currentText ? Number(currentText) : 0

  const counter = { val: isNaN(startValue) ? 0 : startValue }

  return gsap.to(counter, {
    val: numTarget,
    duration,
    ease: 'power2.out',
    onUpdate: () => {
      if (el) {
        el.textContent = `${prefix}${formatter(Math.round(counter.val))}${suffix}`
      }
    },
  })
}

export default {
  isReducedMotion,
  useStaggerReveal,
  animateSidebarFold,
  animateActivePill,
  animateNumberCounter,
}
