'use client'

import type { RefObject } from 'react'
import {
  AlertTriangle,
  MonitorUp,
  ShieldCheck,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { cn } from '@/lib/utils'
import type { CaptureStatus } from '@/lib/types'

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>
  status: CaptureStatus
  error: string | null
  surface: string | null
  changeScore: number
  threshold: number
  sampleCount: number
  sentCount: number
  resolution: [number, number] | null
  onStart: () => void
  onStop: () => void
}

const SURFACE_LABEL: Record<string, string> = {
  window: '单个应用窗口',
  monitor: '整个屏幕',
  browser: '浏览器标签页',
}

export function CaptureStage({
  videoRef,
  status,
  error,
  surface,
  changeScore,
  threshold,
  sampleCount,
  sentCount,
  resolution,
  onStart,
  onStop,
}: Props) {
  const live = status === 'live'
  const oversharing = live && surface !== null && surface !== 'window'
  const savedRatio =
    sampleCount > 0 ? Math.round((1 - sentCount / sampleCount) * 100) : 0

  return (
    <section
      aria-label="游戏窗口捕获"
      className="border-border bg-card flex flex-col overflow-hidden rounded-lg border"
    >
      {/* Instrument header */}
      <header className="border-border flex items-center gap-3 border-b px-3 py-2">
        <span
          aria-hidden="true"
          className={cn(
            'size-2 shrink-0 rounded-full',
            live ? 'bg-primary animate-pulse' : 'bg-muted-foreground/40',
          )}
        />
        <h2 className="font-mono text-xs tracking-widest uppercase">
          视野 / VIEWPORT
        </h2>
        <span className="text-muted-foreground ml-auto font-mono text-[11px] tabular">
          {resolution ? `${resolution[0]}×${resolution[1]}` : '——'}
        </span>
      </header>

      {/* Viewport */}
      <div className="bg-background relative aspect-video w-full">
        <video
          ref={videoRef}
          muted
          playsInline
          className={cn(
            'size-full object-contain transition-opacity',
            live ? 'opacity-100' : 'opacity-0',
          )}
        />

        {/* Corner brackets: the signature framing element of the console. */}
        {live && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-2">
            {[
              'top-0 left-0 border-t-2 border-l-2',
              'top-0 right-0 border-t-2 border-r-2',
              'bottom-0 left-0 border-b-2 border-l-2',
              'bottom-0 right-0 border-b-2 border-r-2',
            ].map((pos) => (
              <span
                key={pos}
                className={cn('border-primary/70 absolute size-4', pos)}
              />
            ))}
          </div>
        )}

        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
            {status === 'error' ? (
              <>
                <AlertTriangle className="text-destructive size-7" />
                <p className="text-muted-foreground max-w-sm text-sm leading-relaxed">
                  {error ?? '捕获失败，请重试。'}
                </p>
              </>
            ) : (
              <>
                <MonitorUp className="text-muted-foreground size-7" />
                <div className="flex flex-col gap-1.5">
                  <p className="text-sm font-medium">尚未选择窗口</p>
                  <p className="text-muted-foreground max-w-xs text-xs leading-relaxed">
                    点击下方按钮后，在弹窗里切到
                    <span className="text-foreground font-medium">「应用窗口」</span>
                    标签，只选你的游戏。
                  </p>
                </div>
              </>
            )}
            <Button
              onClick={onStart}
              disabled={status === 'requesting'}
              size="sm"
            >
              <MonitorUp data-icon="inline-start" />
              {status === 'requesting' ? '等待授权…' : '选择游戏窗口'}
            </Button>
          </div>
        )}
      </div>

      {/* Telemetry strip */}
      <div className="border-border flex flex-col gap-3 border-t px-3 py-3">
        {/* Change meter: shows exactly when the next frame will fire. */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between font-mono text-[11px]">
            <span className="text-muted-foreground tracking-wider uppercase">
              画面变化
            </span>
            <span
              className={cn(
                'tabular',
                changeScore >= threshold
                  ? 'text-primary'
                  : 'text-muted-foreground',
              )}
            >
              {changeScore.toFixed(1)} / 阈值 {threshold}
            </span>
          </div>
          <div className="bg-muted relative h-1.5 w-full overflow-hidden rounded-full">
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-300',
                changeScore >= threshold ? 'bg-primary' : 'bg-muted-foreground/50',
              )}
              style={{ width: `${Math.min(100, changeScore)}%` }}
            />
            <span
              aria-hidden="true"
              className="bg-foreground/60 absolute top-0 h-full w-px"
              style={{ left: `${Math.min(100, threshold)}%` }}
            />
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 font-mono text-[11px]">
          {[
            ['采样', sampleCount],
            ['已发送', sentCount],
            ['省下', `${savedRatio}%`],
          ].map(([label, value]) => (
            <div key={label as string} className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground tracking-wider uppercase">
                {label}
              </dt>
              <dd className="tabular text-sm">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center gap-2">
          {live ? (
            <>
              <Badge variant="secondary" className="font-mono text-[10px]">
                <ShieldCheck data-icon="inline-start" />
                {surface ? (SURFACE_LABEL[surface] ?? surface) : '已连接'}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={onStop}
                className="ml-auto"
              >
                <Square data-icon="inline-start" />
                停止捕获
              </Button>
            </>
          ) : (
            <p className="text-muted-foreground font-mono text-[10px] leading-relaxed">
              待机中 · 无数据外传
            </p>
          )}
        </div>

        {oversharing && (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>你共享的范围超出了一个窗口</AlertTitle>
            <AlertDescription>
              当前共享的是「{surface ? (SURFACE_LABEL[surface] ?? surface) : '未知'}
              」，其他内容也会进入画面。建议停止后重新选择「应用窗口」。
            </AlertDescription>
          </Alert>
        )}
      </div>
    </section>
  )
}
