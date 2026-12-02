import React, { useEffect, useRef } from 'react'
import gsap from 'gsap'

export function AmbientOrbsBackground() {
  const containerRef = useRef(null)
  const orbEmeraldRef = useRef(null)
  const orbIndigoRef = useRef(null)
  const orbAmberRef = useRef(null)

  useEffect(() => {
    // Respect prefers-reduced-motion
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReducedMotion) return

    const ctx = gsap.context(() => {
      // Orb 1: Emerald (Top-Left quadrant drift)
      if (orbEmeraldRef.current) {
        gsap.to(orbEmeraldRef.current, {
          x: '+=80',
          y: '+=60',
          duration: 9,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
        })
      }

      // Orb 2: Indigo / Blue (Center-Right drift)
      if (orbIndigoRef.current) {
        gsap.to(orbIndigoRef.current, {
          x: '-=70',
          y: '+=80',
          duration: 11,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
          delay: 1,
        })
      }

      // Orb 3: Amber / Gold (Bottom-Left drift)
      if (orbAmberRef.current) {
        gsap.to(orbAmberRef.current, {
          x: '+=60',
          y: '-=70',
          duration: 10,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
          delay: 2,
        })
      }
    }, containerRef)

    return () => ctx.revert()
  }, [])

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Orb 1: Emerald Soft Blur */}
      <div
        ref={orbEmeraldRef}
        className="absolute -top-24 -left-20 size-[420px] sm:size-[560px] rounded-full bg-emerald-400/12 dark:bg-emerald-500/10 blur-[100px] sm:blur-[130px] will-change-transform"
      />

      {/* Orb 2: Indigo / Blue Soft Blur */}
      <div
        ref={orbIndigoRef}
        className="absolute top-1/3 -right-28 size-[450px] sm:size-[600px] rounded-full bg-indigo-500/12 dark:bg-indigo-600/12 blur-[110px] sm:blur-[140px] will-change-transform"
      />

      {/* Orb 3: Amber / Warm Gold Soft Blur */}
      <div
        ref={orbAmberRef}
        className="absolute bottom-10 left-1/4 size-[400px] sm:size-[520px] rounded-full bg-amber-400/10 dark:bg-amber-500/8 blur-[100px] sm:blur-[130px] will-change-transform"
      />
    </div>
  )
}

export default AmbientOrbsBackground
