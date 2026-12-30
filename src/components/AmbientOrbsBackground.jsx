import React, { useEffect, useRef } from 'react'
import gsap from 'gsap'

/**
 * 60FPS Ambient Orbs Background:
 * - Pre-softened radial gradients (ZERO CSS filter: blur(...) GPU fill-rate penalty)
 * - Single fixed container with contain: strict
 * - Animates only transform (x, y, scale) and pauses automatically when tab is hidden
 */
export function AmbientOrbsBackground() {
  const containerRef = useRef(null)
  const orbEmeraldRef = useRef(null)
  const orbIndigoRef = useRef(null)
  const orbAmberRef = useRef(null)

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReducedMotion) return

    const tweens = []
    const ctx = gsap.context(() => {
      if (orbEmeraldRef.current) {
        tweens.push(
          gsap.to(orbEmeraldRef.current, {
            x: 70,
            y: 50,
            scale: 1.05,
            duration: 10,
            ease: 'sine.inOut',
            repeat: -1,
            yoyo: true,
          })
        )
      }

      if (orbIndigoRef.current) {
        tweens.push(
          gsap.to(orbIndigoRef.current, {
            x: -60,
            y: 70,
            scale: 1.04,
            duration: 12,
            ease: 'sine.inOut',
            repeat: -1,
            yoyo: true,
            delay: 1,
          })
        )
      }

      if (orbAmberRef.current) {
        tweens.push(
          gsap.to(orbAmberRef.current, {
            x: 55,
            y: -60,
            scale: 1.06,
            duration: 11,
            ease: 'sine.inOut',
            repeat: -1,
            yoyo: true,
            delay: 2,
          })
        )
      }
    }, containerRef)

    const handleVisibility = () => {
      const paused = document.hidden
      tweens.forEach((t) => (paused ? t.pause() : t.resume()))
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      ctx.revert()
    }
  }, [])

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      style={{ contain: 'strict' }}
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Orb 1: Emerald Pre-Softened Radial Gradient */}
      <div
        ref={orbEmeraldRef}
        className="absolute -top-36 -left-32 size-[520px] sm:size-[680px] rounded-full opacity-80 dark:opacity-60"
        style={{
          background:
            'radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, rgba(16, 185, 129, 0.05) 42%, transparent 70%)',
        }}
      />

      {/* Orb 2: Indigo Pre-Softened Radial Gradient */}
      <div
        ref={orbIndigoRef}
        className="absolute top-1/4 -right-36 size-[560px] sm:size-[720px] rounded-full opacity-80 dark:opacity-65"
        style={{
          background:
            'radial-gradient(circle, rgba(99, 102, 241, 0.16) 0%, rgba(99, 102, 241, 0.05) 42%, transparent 70%)',
        }}
      />

      {/* Orb 3: Amber Pre-Softened Radial Gradient */}
      <div
        ref={orbAmberRef}
        className="absolute bottom-0 left-1/4 size-[480px] sm:size-[640px] rounded-full opacity-75 dark:opacity-55"
        style={{
          background:
            'radial-gradient(circle, rgba(245, 158, 11, 0.13) 0%, rgba(245, 158, 11, 0.04) 42%, transparent 70%)',
        }}
      />
    </div>
  )
}

export default AmbientOrbsBackground
