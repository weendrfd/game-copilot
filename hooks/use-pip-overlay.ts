'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Document Picture-in-Picture: a real OS-level always-on-top window that can
 * host arbitrary DOM. This is the only way a web page can float above a
 * fullscreen-windowed game, which is exactly what a desktop-pet overlay needs.
 *
 * Chrome/Edge 116+. Not in the TS DOM lib yet, hence the local declarations.
 */
type PipRequestOptions = {
  width?: number
  height?: number
  disallowReturnToOpener?: boolean
  preferInitialWindowPlacement?: boolean
}

type DocumentPiP = {
  requestWindow: (options?: PipRequestOptions) => Promise<Window>
  window: Window | null
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPiP
  }
}

export function isPipSupported() {
  return (
    typeof window !== 'undefined' &&
    'documentPictureInPicture' in window &&
    typeof window.documentPictureInPicture?.requestWindow === 'function'
  )
}

/**
 * Mirror the host page's CSS into the PiP document.
 *
 * Same-origin sheets can be serialized rule by rule. Cross-origin sheets throw
 * on .cssRules access, so those get re-linked by href instead. Tailwind v4 in
 * dev also lands in adoptedStyleSheets, which we hand over by reference.
 */
function copyStyles(target: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n')
      const style = target.document.createElement('style')
      style.textContent = css
      target.document.head.appendChild(style)
    } catch {
      if (!sheet.href) continue
      const link = target.document.createElement('link')
      link.rel = 'stylesheet'
      link.href = sheet.href
      if (sheet.media.mediaText) link.media = sheet.media.mediaText
      target.document.head.appendChild(link)
    }
  }

  if (document.adoptedStyleSheets.length) {
    target.document.adoptedStyleSheets = [...document.adoptedStyleSheets]
  }
}

type Options = {
  width?: number
  height?: number
  /** Called when the user closes the floating window from its own titlebar. */
  onClose?: () => void
}

export function usePipOverlay({ width = 340, height = 420, onClose }: Options = {}) {
  const [pipWindow, setPipWindow] = useState<Window | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Support detection can only answer truthfully in a browser. Reporting the
  // real value during SSR is impossible, so we report false until mounted —
  // otherwise the server markup (disabled) and the client tree (enabled)
  // disagree and React throws a hydration mismatch.
  const [supported, setSupported] = useState(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    setSupported(isPipSupported())
  }, [])

  const close = useCallback(() => {
    // Closing fires pagehide, which clears state via the listener below.
    window.documentPictureInPicture?.window?.close()
  }, [])

  const open = useCallback(async () => {
    setError(null)
    if (!isPipSupported()) {
      setError('这个浏览器不支持悬浮窗，请用桌面版 Chrome 或 Edge 116 以上。')
      return
    }

    try {
      const pip = await window.documentPictureInPicture!.requestWindow({
        width,
        height,
        preferInitialWindowPlacement: false,
      })

      copyStyles(pip)
      pip.document.title = '副驾'
      // The overlay sits on top of a game, so it manages its own scroll.
      pip.document.documentElement.classList.add('bg-background')
      pip.document.body.classList.add(
        'bg-background',
        'text-foreground',
        'overflow-hidden',
        'antialiased',
      )

      pip.addEventListener('pagehide', () => {
        setPipWindow(null)
        onCloseRef.current?.()
      })

      setPipWindow(pip)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(
        message.includes('user gesture')
          ? '请直接点击按钮打开悬浮窗。'
          : message,
      )
    }
  }, [height, width])

  // Never leave an orphaned floating window behind on unmount.
  useEffect(() => () => close(), [close])

  return { pipWindow, open, close, error, supported }
}
