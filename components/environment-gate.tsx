'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

type Env =
  | { ok: true }
  /** Cross-origin iframe without allow="display-capture" — e.g. the v0 preview. */
  | { ok: false; reason: 'embedded' }
  /** getDisplayMedia is missing entirely (mobile browsers, old browsers). */
  | { ok: false; reason: 'unsupported' }

/**
 * Screen capture has hard environment requirements that are invisible until the
 * user clicks and nothing happens. Detect them up front and say so plainly.
 */
function detect(): Env {
  const embedded = window.self !== window.top
  if (embedded) {
    // Permissions Policy is the authoritative check, but it isn't universally
    // exposed, so an unknown answer inside a frame is treated as blocked.
    const policy = (
      document as Document & {
        featurePolicy?: { allowsFeature(feature: string): boolean }
      }
    ).featurePolicy
    const allowed =
      typeof policy?.allowsFeature === 'function'
        ? policy.allowsFeature('display-capture')
        : false
    if (!allowed) return { ok: false, reason: 'embedded' }
  }
  if (!navigator.mediaDevices?.getDisplayMedia) {
    return { ok: false, reason: 'unsupported' }
  }
  return { ok: true }
}

export function EnvironmentGate() {
  // Runs after mount only: window/navigator don't exist during SSR.
  const [env, setEnv] = useState<Env | null>(null)
  useEffect(() => setEnv(detect()), [])

  if (!env || env.ok) return null

  return (
    <Alert variant="destructive">
      <TriangleAlert />
      {env.reason === 'embedded' ? (
        <>
          <AlertTitle>在预览窗口里无法捕获屏幕</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p className="leading-relaxed">
              这个页面正嵌在一个 iframe 里，浏览器不允许 iframe 发起屏幕捕获。请在
              <span className="text-foreground font-medium">独立标签页</span>
              打开，并且必须是你
              <span className="text-foreground font-medium">本机</span>
              的浏览器，才能选到你本机的游戏窗口。
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => window.open(window.location.href, '_blank')}
            >
              <ExternalLink data-icon="inline-start" />
              在新标签页打开
            </Button>
          </AlertDescription>
        </>
      ) : (
        <>
          <AlertTitle>当前浏览器不支持窗口捕获</AlertTitle>
          <AlertDescription>
            屏幕捕获只在桌面版浏览器可用（推荐 Chrome 或 Edge）。手机和平板浏览器
            没有这个能力，只能作为查看用的第二屏幕。
          </AlertDescription>
        </>
      )}
    </Alert>
  )
}
