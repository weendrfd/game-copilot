'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CaptureStatus } from '@/lib/types'

/**
 * Size of the tiny grayscale "signature" used for change detection.
 * Small on purpose: we want to notice that the scene changed, not what changed,
 * and comparing 48x27 pixels costs nothing even at 1 Hz.
 */
const SIG_W = 48
const SIG_H = 27

export type SampledFrame = {
  /** Full data URL, used for the thumbnail in the transcript. */
  dataUrl: string
  /** Bare base64 payload, which is what the model actually receives. */
  base64: string
  /** 0-100, how different this frame is from the previous sample. */
  changeScore: number
  at: number
}

type CaptureOptions = {
  intervalSec: number
  frameWidth: number
  changeThreshold: number
  /** Emit a frame at least this often even when nothing moved. 0 disables. */
  heartbeatSec: number
  onFrame: (frame: SampledFrame) => void
  /** Gate: return false to skip a tick, e.g. while a request is in flight. */
  canSend: () => boolean
}

export function useCapture(options: CaptureOptions) {
  const [status, setStatus] = useState<CaptureStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  /** 'window' | 'monitor' | 'browser' — used to warn about oversharing. */
  const [surface, setSurface] = useState<string | null>(null)
  const [changeScore, setChangeScore] = useState(0)
  const [sampleCount, setSampleCount] = useState(0)
  const [sentCount, setSentCount] = useState(0)
  const [resolution, setResolution] = useState<[number, number] | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const prevSigRef = useRef<Uint8ClampedArray | null>(null)
  const lastSentAtRef = useRef(0)

  // Keep the newest options in a ref so the sampling loop never has to restart.
  const optsRef = useRef(options)
  optsRef.current = options

  const getCanvas = (ref: React.RefObject<HTMLCanvasElement | null>) => {
    if (!ref.current) ref.current = document.createElement('canvas')
    return ref.current
  }

  /** Render the current video frame to a JPEG data URL. */
  const grabFrame = useCallback((): string | null => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return null

    const canvas = getCanvas(frameCanvasRef)
    const targetW = Math.min(optsRef.current.frameWidth, video.videoWidth)
    const targetH = Math.round(video.videoHeight * (targetW / video.videoWidth))
    canvas.width = targetW
    canvas.height = targetH

    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, targetW, targetH)
    // 0.62 keeps UI text legible while roughly halving the payload vs 0.9.
    return canvas.toDataURL('image/jpeg', 0.62)
  }, [])

  /** Mean absolute pixel difference against the previous sample, as 0-100. */
  const measureChange = useCallback((): number => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return 0

    const canvas = getCanvas(sigCanvasRef)
    canvas.width = SIG_W
    canvas.height = SIG_H
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return 0

    ctx.drawImage(video, 0, 0, SIG_W, SIG_H)
    const next = ctx.getImageData(0, 0, SIG_W, SIG_H).data
    const prev = prevSigRef.current

    // Copy, because getImageData's buffer is reused on the next read.
    prevSigRef.current = new Uint8ClampedArray(next)
    if (!prev) return 100 // First frame is always "fully new".

    let total = 0
    // Step by 4 to sample one channel per pixel; luminance-adjacent and 4x cheaper.
    for (let i = 0; i < next.length; i += 4) {
      total += Math.abs(next[i] - prev[i])
    }
    const pixels = next.length / 4
    return Math.min(100, (total / pixels / 255) * 100)
  }, [])

  const stop = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    prevSigRef.current = null
    setStatus('idle')
    setSurface(null)
    setChangeScore(0)
    setResolution(null)
  }, [])

  /** Self-scheduling sample loop. Reschedules from the tail so slow ticks never pile up. */
  const scheduleTick = useCallback(() => {
    const { intervalSec } = optsRef.current
    timerRef.current = window.setTimeout(() => {
      const opts = optsRef.current
      const score = measureChange()
      setChangeScore(score)
      setSampleCount((n) => n + 1)

      const video = videoRef.current
      if (video?.videoWidth) {
        setResolution([video.videoWidth, video.videoHeight])
      }

      const sinceSent = (Date.now() - lastSentAtRef.current) / 1000
      const heartbeatDue =
        opts.heartbeatSec > 0 && sinceSent >= opts.heartbeatSec
      const changed = score >= opts.changeThreshold

      if ((changed || heartbeatDue) && opts.canSend()) {
        const dataUrl = grabFrame()
        if (dataUrl) {
          lastSentAtRef.current = Date.now()
          setSentCount((n) => n + 1)
          opts.onFrame({
            dataUrl,
            base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
            changeScore: score,
            at: Date.now(),
          })
        }
      }

      scheduleTick()
    }, Math.max(500, intervalSec * 1000))
  }, [grabFrame, measureChange])

  const start = useCallback(async () => {
    setError(null)
    setStatus('requesting')
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('当前浏览器不支持窗口捕获，请使用桌面版 Chrome 或 Edge。')
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        // A modest frameRate is plenty: we sample at ~0.25-1 Hz anyway.
        video: { frameRate: { ideal: 10, max: 15 } },
        audio: false,
      })

      streamRef.current = stream
      const track = stream.getVideoTracks()[0]
      setSurface(track.getSettings().displaySurface ?? null)

      // Fires when the user hits the browser's own "Stop sharing" bar.
      track.addEventListener('ended', () => stop())

      const video = videoRef.current
      if (!video) throw new Error('播放器未就绪，请重试。')
      video.srcObject = stream
      await video.play()

      prevSigRef.current = null
      lastSentAtRef.current = 0
      setSampleCount(0)
      setSentCount(0)
      setStatus('live')
      scheduleTick()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      // The user closing the picker is a normal outcome, not a failure.
      const cancelled =
        message.includes('Permission denied') || message.includes('NotAllowed')
      setError(cancelled ? null : message)
      setStatus(cancelled ? 'idle' : 'error')
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [scheduleTick, stop])

  useEffect(() => stop, [stop])

  return {
    videoRef,
    status,
    error,
    surface,
    changeScore,
    sampleCount,
    sentCount,
    resolution,
    start,
    stop,
    /** Grab the current frame immediately, bypassing change detection. */
    grabFrame,
  }
}
