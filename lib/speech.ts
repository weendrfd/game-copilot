import type { TtsConfig } from './types'

/**
 * Text-to-speech through the browser's built-in engine.
 *
 * Chosen over a hosted TTS model on purpose: it is free, adds no network
 * round-trip on top of the inference latency we already pay, and — importantly
 * for this tool — the AI's spoken advice never leaves the machine.
 * The voice list comes from the OS, so users pick a real system voice.
 */

export function speechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

export function listVoices(): SpeechSynthesisVoice[] {
  if (!speechSupported()) return []
  return window.speechSynthesis.getVoices()
}

/**
 * Voices load asynchronously in Chrome, so callers need to re-read the list
 * once `voiceschanged` fires. Returns an unsubscribe function.
 */
export function onVoicesReady(callback: () => void) {
  if (!speechSupported()) return () => {}
  const synth = window.speechSynthesis
  synth.addEventListener('voiceschanged', callback)
  return () => synth.removeEventListener('voiceschanged', callback)
}

export function speak(text: string, voiceURI: string, rate: number) {
  if (!speechSupported() || !text.trim()) return
  const synth = window.speechSynthesis
  // Barge-in: the newest advice matters more than finishing the last line.
  synth.cancel()

  const utterance = new SpeechSynthesisUtterance(text)
  const voice = synth.getVoices().find((v) => v.voiceURI === voiceURI)
  if (voice) utterance.voice = voice
  utterance.rate = rate
  utterance.lang = voice?.lang ?? 'zh-CN'
  synth.speak(utterance)
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel()
  stopRemote()
}

// ---------------------------------------------------------------- hosted TTS

/**
 * The single audio element every hosted line plays through. Reusing one
 * element means a new line naturally interrupts the previous one, matching the
 * barge-in behaviour of the browser engine.
 */
let audioEl: HTMLAudioElement | null = null
/** Revoked on replacement so long sessions do not leak blob URLs. */
let audioUrl: string | null = null
/** Bumped per request so a slow response cannot overwrite a newer one. */
let requestSeq = 0

function stopRemote() {
  requestSeq += 1
  if (audioEl) {
    audioEl.pause()
    audioEl.removeAttribute('src')
  }
  if (audioUrl) {
    URL.revokeObjectURL(audioUrl)
    audioUrl = null
  }
}

/**
 * Speaks through a hosted TTS provider by way of our own API route.
 *
 * Resolves once playback starts, and throws with a readable message on
 * failure so the caller can surface it and fall back to the browser engine.
 */
export async function speakRemote(
  text: string,
  config: TtsConfig,
): Promise<void> {
  if (!text.trim()) return

  stopRemote()
  const seq = requestSeq

  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, config }),
  })

  if (!res.ok) {
    throw new Error((await res.text()) || '语音合成失败')
  }

  const blob = await res.blob()
  // A newer line started while this audio was downloading; discard this one.
  if (seq !== requestSeq) return

  if (!audioEl) audioEl = new Audio()
  audioUrl = URL.createObjectURL(blob)
  audioEl.src = audioUrl
  audioEl.playbackRate = 1

  try {
    await audioEl.play()
  } catch {
    // Autoplay is blocked until the page has been interacted with. Starting
    // capture counts as interaction, so this only bites before that.
    throw new Error('浏览器拦截了自动播放，先在页面上点一下再试')
  }
}

/** Routes one line to whichever engine is configured. */
export async function speakWith(
  text: string,
  tts: TtsConfig,
  voiceURI: string,
  rate: number,
): Promise<void> {
  if (tts.provider === 'custom') {
    await speakRemote(text, tts)
    return
  }
  speak(text, voiceURI, rate)
}
