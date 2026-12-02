'use client'

import { useCallback, useEffect, useState } from 'react'

/**
 * Settings and personas are deliberately kept on this machine only.
 * The whole point of this tool is that nothing leaves the computer except the
 * frames of the one window you explicitly picked, so there is no account and
 * no server-side profile to leak.
 */
export function useLocalState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial)
  const [loaded, setLoaded] = useState(false)

  // Read after mount so server and client render the same first paint.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key)
      if (raw) setValue(JSON.parse(raw) as T)
    } catch {
      // Corrupt or unavailable storage: fall back to defaults silently.
    }
    setLoaded(true)
  }, [key])

  useEffect(() => {
    if (!loaded) return
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Quota exceeded or private mode: keep running in memory.
    }
  }, [key, value, loaded])

  const patch = useCallback((partial: Partial<T>) => {
    setValue((prev) => ({ ...prev, ...partial }))
  }, [])

  return { value, setValue, patch, loaded }
}
