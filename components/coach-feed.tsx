'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  CornerDownLeft,
  Eraser,
  Minus,
  Plus,
  Radio,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import type { CoachMessage, PanelStyle } from '@/lib/types'

type Props = {
  personaName: string
  messages: CoachMessage[]
  busy: boolean
  autoSpeak: boolean
  onAutoSpeakChange: (v: boolean) => void
  voiceEnabled: boolean
  onVoiceToggle: () => void
  panel: PanelStyle
  onPanelChange: (patch: Partial<PanelStyle>) => void
  onAsk: (question: string) => void
  onClear: () => void
  canAsk: boolean
}

export function CoachFeed({
  personaName,
  messages,
  busy,
  autoSpeak,
  onAutoSpeakChange,
  voiceEnabled,
  onVoiceToggle,
  panel,
  onPanelChange,
  onAsk,
  onClear,
  canAsk,
}: Props) {
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const pinnedRef = useRef(true)

  // Follow the tail only while the user is already at the bottom, so reading
  // back through older advice isn't yanked away by a new observation.
  useEffect(() => {
    const el = scrollRef.current
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const submit = () => {
    const text = draft.trim()
    if (!text || !canAsk) return
    onAsk(text)
    setDraft('')
  }

  return (
    <section
      aria-label="AI 提示面板"
      className="border-border bg-card flex min-h-0 flex-col overflow-hidden rounded-lg border"
      style={{ opacity: panel.opacity / 100 }}
    >
      <header className="border-border flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2">
        <span
          aria-hidden="true"
          className={cn(
            'size-2 shrink-0 rounded-full',
            busy ? 'bg-primary animate-pulse' : 'bg-muted-foreground/40',
          )}
        />
        <h2 className="font-mono text-xs tracking-widest uppercase">
          {personaName}
        </h2>

        <div className="ml-auto flex items-center gap-1">
          {/* Readout size: the panel sits over a game, so this must be quick. */}
          <div className="border-border flex items-center rounded-md border">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="缩小字号"
              onClick={() =>
                onPanelChange({ fontSize: Math.max(11, panel.fontSize - 1) })
              }
            >
              <Minus />
            </Button>
            <span className="text-muted-foreground w-7 text-center font-mono text-[10px] tabular">
              {panel.fontSize}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="放大字号"
              onClick={() =>
                onPanelChange({ fontSize: Math.min(24, panel.fontSize + 1) })
              }
            >
              <Plus />
            </Button>
          </div>

          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={voiceEnabled ? '关闭语音朗读' : '开启语音朗读'}
            onClick={onVoiceToggle}
            className={cn(voiceEnabled && 'text-primary')}
          >
            {voiceEnabled ? <Volume2 /> : <VolumeX />}
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="清空记录"
            onClick={onClear}
          >
            <Eraser />
          </Button>
        </div>
      </header>

      {/* Autonomous-observation switch: the "hybrid" half of hybrid mode. */}
      <div className="border-border bg-muted/30 flex items-center gap-2.5 border-b px-3 py-2">
        <Radio
          className={cn(
            'size-3.5 shrink-0',
            autoSpeak ? 'text-primary' : 'text-muted-foreground',
          )}
        />
        <label
          htmlFor="auto-speak"
          className="flex-1 cursor-pointer text-xs leading-snug"
        >
          主动播报
          <span className="text-muted-foreground ml-1.5">
            画面有变化时自己开口
          </span>
        </label>
        <Switch
          id="auto-speak"
          checked={autoSpeak}
          onCheckedChange={onAutoSpeakChange}
        />
      </div>

      {/* Transcript */}
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          pinnedRef.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 48
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3"
        style={{ height: panel.height, fontSize: panel.fontSize }}
      >
        {messages.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-xs leading-relaxed">
            开始捕获后，{personaName}会看着你的画面说话。
            <br />
            你也可以随时在下面问问题。
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {messages.map((m) => (
              <li key={m.id} className="flex gap-2.5 leading-relaxed">
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-[0.45em] shrink-0 font-mono text-[10px]',
                    m.role === 'ai'
                      ? 'text-primary'
                      : m.role === 'you'
                        ? 'text-muted-foreground'
                        : 'text-destructive',
                  )}
                >
                  {m.role === 'ai' ? '▸' : m.role === 'you' ? '·' : '!'}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {/* The vision model's raw reading, shown only while tuning. */}
                  {m.observation && (
                    <p className="text-muted-foreground border-border border-l-2 pl-2 font-mono text-[10px] leading-relaxed">
                      {m.observation}
                    </p>
                  )}
                  <p
                    className={cn(
                      'min-w-0 wrap-anywhere whitespace-pre-wrap',
                      m.role === 'ai' && 'text-foreground',
                      m.role === 'you' && 'text-muted-foreground',
                      m.role === 'system' && 'text-destructive text-xs',
                    )}
                  >
                    {m.text}
                    {m.streaming && (
                      <span className="bg-primary ml-0.5 inline-block h-[1em] w-[2px] animate-pulse align-text-bottom" />
                    )}
                  </p>
                </div>
                {m.thumb && (
                  <img
                    src={m.thumb || '/placeholder.svg'}
                    alt=""
                    className="border-border mt-0.5 h-8 w-14 shrink-0 rounded-sm border object-cover opacity-50"
                  />
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Composer */}
      <div className="border-border flex items-end gap-2 border-t p-2">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter submits, but never while a CJK IME is composing.
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault()
              submit()
            }
          }}
          rows={1}
          placeholder={canAsk ? '问点什么…' : '先开始捕获窗口'}
          disabled={!canAsk}
          className="max-h-24 min-h-9 resize-none py-2 text-sm"
        />
        <Button
          size="icon"
          onClick={submit}
          disabled={!canAsk || !draft.trim()}
          aria-label="发送问题"
        >
          {busy ? <Spinner /> : <CornerDownLeft />}
        </Button>
      </div>

      {/* Opacity: lets the panel sit unobtrusively next to a game. */}
      <div className="border-border text-muted-foreground flex items-center gap-2 border-t px-3 py-1.5 font-mono text-[10px]">
        <ChevronDown className="size-3" />
        <span className="tracking-wider uppercase">不透明度</span>
        <input
          type="range"
          min={30}
          max={100}
          value={panel.opacity}
          onChange={(e) => onPanelChange({ opacity: Number(e.target.value) })}
          aria-label="面板不透明度"
          className="accent-primary h-1 flex-1 cursor-pointer"
        />
        <span className="tabular w-8 text-right">{panel.opacity}%</span>
      </div>
    </section>
  )
}
