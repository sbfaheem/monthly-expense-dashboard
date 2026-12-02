import React, { useState, useEffect, useRef } from 'react'
import { Volume2, Square } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'

/**
 * 1-Tap Voice Readout Button using native Web Speech API (window.speechSynthesis).
 * Tailored for non-technical and illiterate residents in Urdu (ur-PK/ur-IN) and English.
 */
export function VoiceReadoutButton({
  textEn = '',
  textUr = '',
  className = '',
  compact = false,
}) {
  const { lang } = useLanguage()
  const isUrdu = lang === 'ur'

  const [isSpeaking, setIsSpeaking] = useState(false)
  const utteranceRef = useRef(null)

  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'

  // Cancel any active speech automatically on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  // Stop speech if language switches mid-readout
  useEffect(() => {
    if (isSpeaking && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      // Schedule state reset asynchronously to avoid effect cascade
      const id = setTimeout(() => setIsSpeaking(false), 0)
      return () => clearTimeout(id)
    }
  }, [lang, isSpeaking])

  const handleStop = (e) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    utteranceRef.current = null
    setIsSpeaking(false)
  }

  const handleListen = (e) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation()
    if (!isSupported) return

    const synth = window.speechSynthesis
    synth.cancel()

    const spokenText = isUrdu ? textUr || textEn : textEn || textUr
    if (!spokenText) return

    const utterance = new window.SpeechSynthesisUtterance(spokenText)
    const voices = synth.getVoices ? synth.getVoices() : []

    if (isUrdu) {
      const urVoice =
        voices.find((v) => v.lang?.toLowerCase() === 'ur-pk') ||
        voices.find((v) => v.lang?.toLowerCase() === 'ur-in') ||
        voices.find((v) => v.lang?.toLowerCase().startsWith('ur'))
      if (urVoice) {
        utterance.voice = urVoice
        utterance.lang = urVoice.lang
      } else {
        utterance.lang = 'ur-PK'
      }
      utterance.rate = 0.92
    } else {
      const enVoice =
        voices.find((v) => v.lang?.toLowerCase() === 'en-pk') ||
        voices.find((v) => v.lang?.toLowerCase() === 'en-gb') ||
        voices.find((v) => v.lang?.toLowerCase().startsWith('en'))
      if (enVoice) {
        utterance.voice = enVoice
        utterance.lang = enVoice.lang
      } else {
        utterance.lang = 'en-US'
      }
      utterance.rate = 0.95
    }

    utterance.onstart = () => setIsSpeaking(true)
    utterance.onend = () => {
      utteranceRef.current = null
      setIsSpeaking(false)
    }
    utterance.onerror = () => {
      utteranceRef.current = null
      setIsSpeaking(false)
    }

    utteranceRef.current = utterance
    setIsSpeaking(true)
    synth.speak(utterance)
  }

  if (!isSupported) return null

  return (
    <div className={`inline-flex items-center gap-2 flex-wrap ${className}`}>
      {!isSpeaking ? (
        <button
          type="button"
          onClick={handleListen}
          className={`inline-flex items-center gap-2 rounded-2xl border border-indigo-400/45 bg-indigo-500/12 hover:bg-indigo-500/22 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/30 text-indigo-800 dark:text-indigo-200 font-black shadow-xs transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
            compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-xs sm:text-sm'
          }`}
          title={isUrdu ? 'آواز میں خلاصہ سنیں' : 'Listen to voice summary'}
          aria-label={isUrdu ? 'سنیں' : 'Listen'}
        >
          <Volume2 size={compact ? 16 : 18} className="text-indigo-600 dark:text-indigo-300 shrink-0" />
          <span className={isUrdu ? 'font-urdu' : ''}>
            {isUrdu ? 'سنیں (Listen)' : 'Listen / سنیں'}
          </span>
        </button>
      ) : (
        <div className="inline-flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-black animate-pulse whitespace-nowrap">
            <Volume2 size={16} className="text-emerald-600 dark:text-emerald-300 shrink-0" />
            <span className={isUrdu ? 'font-urdu' : ''}>
              {isUrdu ? 'آواز جاری ہے...' : 'Speaking...'}
            </span>
          </span>

          <button
            type="button"
            onClick={handleStop}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap"
            aria-label={isUrdu ? 'بند کریں' : 'Stop'}
          >
            <Square size={13} className="fill-white shrink-0" />
            <span className={isUrdu ? 'font-urdu' : ''}>
              {isUrdu ? 'بند کریں' : 'Stop / بند کریں'}
            </span>
          </button>
        </div>
      )}
    </div>
  )
}

export default VoiceReadoutButton
