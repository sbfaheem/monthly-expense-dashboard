import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'

// Configure GSAP & ScrollTrigger once at startup for 60FPS scroll performance
if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger)
  gsap.config({ force3D: true, nullTargetWarn: false })
  ScrollTrigger.config({ ignoreMobileResize: true })
}

/**
 * Check if the user has requested reduced motion.
 */
export const isReducedMotion = () => {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * useStaggerReveal:
 * Smoothly reveals dashboard cards with clean teardown via useGSAP.
 * Animates only opacity & y (duration 0.35s, stagger 0.03s), clears transform/willChange on complete.
 */
export function useStaggerReveal(containerRef, selector = '.glass-card', deps = []) {
  useGSAP(
    () => {
      if (!containerRef?.current) return
      const elements = containerRef.current.querySelectorAll(selector)
      if (!elements || elements.length === 0) return

      if (isReducedMotion()) {
        gsap.set(elements, { opacity: 1, y: 0 })
        return
      }

      gsap.fromTo(
        elements,
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.35,
          stagger: 0.03,
          ease: 'power2.out',
          clearProps: 'transform,willChange,opacity',
        }
      )
    },
    { scope: containerRef, dependencies: deps }
  )
}

/**
 * animateSidebarFold:
 * Smoothly animates sidebar width between 256px and 76px.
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
        clearProps: 'willChange',
      },
      '-=0.05'
    )
  } else {
    tl.to(sidebarEl, {
      width: 256,
      duration: 0.35,
      ease: 'power3.inOut',
      clearProps: 'willChange',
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
    clearProps: 'willChange',
  })
}

/**
 * animateNumberCounter:
 * Smoothly counts up PKR KPI values when switching months.
 */
export function animateNumberCounter(
  el,
  targetValue,
  { duration = 0.6, prefix = '', suffix = '', formatter = (n) => Number(n).toLocaleString('en-PK') } = {}
) {
  if (!el) return null
  const numTarget = Number(targetValue) || 0

  if (isReducedMotion()) {
    el.textContent = `${prefix}${formatter(numTarget)}${suffix}`
    return null
  }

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
