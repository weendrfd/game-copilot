'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Minus, Plus, Send, Volume2, VolumeX, Zap, ZapOff } from 'lucide-react'
import type { CoachMessage } from '@/lib/types'
import { cn } from '@/lib/utils'

type Props = {
  /** The Document PiP window to render into. */
  pipWindow: Window
  personaName: string
  messages: CoachMessage[]
  busy: boolean
  autoSpeak: boolean
  onAutoSpeakChange: (next: boolean) => void
  voiceEnabled: boolean
  onVoiceToggle: () => void
  onAsk: (question: string) => void
  canAsk: boolean
}

/** How many past lines stay visible above the newest one. */
const TAIL = 6

export function PetOverlay({
  pipWindow,
  personaName,
  messages,
  busy,
  autoSpeak,
  onAutoSpeakChange,
  voiceEnabled,
  onVoiceToggle,
  onAsk,
  canAsk,
}: Props) {
  const [fontSize, setFontSize] = useState(14)
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const visible = useMemo(
    () => messages.filter((m) => m.role !== 'system').slice(-TAIL),
    [messages],
  )
  const newest = visible.at(-1)
  const speaking = Boolean(newest?.streaming)

  // Follow the newest line; the overlay is small so it scrolls constantly.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [visible, busy])

  const submit = () => {
    const q = draft.trim()
    if (!q || !canAsk) return
    onAsk(q)
    setDraft('')
  }

  return createPortal(
    <div className="flex h-screen flex-col gap-2 p-3">
      {/* Pet + status. The sprite is the one decorative element that earns its place. */}
      <div className="flex items-center gap-3">
        <div className="relative shrink-0">
          <img
            src="/pet-copilot.png"
            alt=""
            className={cn(
              'size-14 select-none object-contain transition-transform duration-500',
              busy && 'animate-pulse',
              speaking && 'scale-105',
            )}
            style={{ animation: busy ? undefined : 'petBob 3.5s ease-in-out infinite' }}
          />
          <span
            className={cn(
              'absolute right-0 bottom-0 size-3 rounded-full border-2',
              'border-background',
              busy
                ? 'bg-primary animate-pulse'
                : canAsk
                  ? 'bg-primary'
                  : 'bg-muted-foreground',
            )}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium text-sm">{personaName}</span>
          <span className="text-muted-foreground text-xs">
            {busy ? '正在看画面…' : canAsk ? '待命中' : '未连接画面'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onAutoSpeakChange(!autoSpeak)}
            title={autoSpeak ? '主动播报：开' : '主动播报：关'}
            className={cn(
              'rounded p-1.5 transition-colors',
              autoSpeak
                ? 'text-primary hover:bg-primary/10'
                : 'text-muted-foreground hover:bg-muted',
            )}
          >
            {autoSpeak ? <Zap className="size-4" /> : <ZapOff className="size-4" />}
            <span className="sr-only">切换主动播报</span>
          </button>
          <button
            type="button"
            onClick={onVoiceToggle}
            title={voiceEnabled ? '语音：开' : '语音：关'}
            className={cn(
              'rounded p-1.5 transition-colors',
              voiceEnabled
                ? 'text-primary hover:bg-primary/10'
                : 'text-muted-foreground hover:bg-muted',
            )}
          >
            {voiceEnabled ? (
              <Volume2 className="size-4" />
            ) : (
              <VolumeX className="size-4" />
            )}
            <span className="sr-only">切换语音</span>
          </button>
        </div>
      </div>

      {/* Transcript. Font size is adjustable because this sits over a game. */}
      <div
        ref={scrollRef}
        className="border-border bg-card/60 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-lg border p-2"
        style={{ fontSize }}
      >
        {visible.length === 0 ? (
          <p className="text-muted-foreground m-auto px-2 text-center text-xs leading-relaxed">
            {canAsk
              ? '画面变化时我会主动开口。'
              : '回到主窗口点「选择游戏窗口」。'}
          </p>
        ) : (
          visible.map((m) => (
            <div
              key={m.id}
              className={cn(
                'rounded-md px-2 py-1.5 leading-relaxed',
                m.role === 'you'
                  ? 'bg-primary/12 text-foreground ml-6'
                  : 'bg-muted/50 text-foreground mr-2',
              )}
            >
              {m.text || (m.streaming ? '…' : '')}
            </div>
          ))
        )}
      </div>

      {/* Ask + font controls on one row to save vertical space. */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.max(11, s - 1))}
            className="text-muted-foreground hover:bg-muted rounded p-1"
            title="缩小字号"
          >
            <Minus className="size-3.5" />
            <span className="sr-only">缩小字号</span>
          </button>
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.min(22, s + 1))}
            className="text-muted-foreground hover:bg-muted rounded p-1"
            title="放大字号"
          >
            <Plus className="size-3.5" />
            <span className="sr-only">放大字号</span>
          </button>
        </div>

        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault()
              submit()
            }
          }}
          disabled={!canAsk}
          placeholder={canAsk ? '问一句…' : '未连接'}
          className={cn(
            'border-border bg-background text-foreground placeholder:text-muted-foreground',
            'min-w-0 flex-1 rounded-md border px-2 py-1.5 text-xs',
            'focus:border-primary focus:outline-none disabled:opacity-50',
          )}
        />

        <button
          type="button"
          onClick={submit}
          disabled={!canAsk || !draft.trim()}
          className={cn(
            'bg-primary text-primary-foreground rounded-md p-1.5',
            'transition-opacity hover:opacity-90 disabled:opacity-40',
          )}
          title="发送"
        >
          <Send className="size-3.5" />
          <span className="sr-only">发送</span>
        </button>
      </div>

      {/* Scoped keyframes: the PiP document has its own style tree. */}
      <style>{`
        @keyframes petBob {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-5px); }
        }
      `}</style>
    </div>,
    pipWindow.document.body,
  )
}
