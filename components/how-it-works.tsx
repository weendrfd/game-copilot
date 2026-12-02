import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Separator } from '@/components/ui/separator'
import { TriangleAlert } from 'lucide-react'

const PIPELINE = [
  {
    title: '你亲手挑一个窗口',
    body: '浏览器弹出系统级选择器，切到「应用窗口」标签只选游戏。这一步之后，数据流里只有那个窗口的像素——是操作系统在做隔离，不是代码在过滤，所以你的聊天软件、浏览器、第二块屏幕根本不存在于这条管道里。',
  },
  {
    title: '按固定节拍偷看一眼',
    body: '视频流被画进一块隐藏的 canvas。这里不做 30 帧每秒的录制，而是按你设的间隔取一张静态图，压成 JPEG。间隔和精度都能调，因为动作游戏和回合制游戏需要的节奏完全不同。',
  },
  {
    title: '画面没变就不花钱',
    body: '每次取样时，同一帧还会被缩到 48×27 的灰度缩略图，跟上一次比较平均像素差。差异低于阈值就直接丢掉，不发请求。你挂着菜单发呆的那几分钟，一分钱都不会花。',
  },
  {
    title: '带着最近几帧一起问',
    body: '触发发送时，最近 N 帧会一起交给多模态模型。单帧只能看到「现在」，几帧连起来才能看出「血条在掉」「敌人在靠近」这类趋势。',
  },
  {
    title: '角色提示词决定它是谁',
    body: '你的角色提示词作为 system prompt，加上一份固定的格式约定（一次只说一件事、不自称 AI、没话说就静默）。模型返回的文字流式打进面板，可选用系统语音念出来。',
  },
]

const LIMITS = [
  ['独占全屏抓不到', '游戏要设成「无边框窗口化」，浏览器才能捕获到它。'],
  ['延迟 1-3 秒', '抽帧、上传、推理、返回加起来就是这个量级。做不了格斗游戏的帧级反应，适合策略、解谜、建造、RPG。'],
  ['少数游戏会黑屏', '带反截图保护的客户端（多为手游模拟器、部分反外挂）会捕获成纯黑。'],
  ['竞技网游注意规则', '实时决策辅助可能违反对战类网游的用户协议。单机和 PvE 完全没问题。'],
]

export function HowItWorks() {
  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-col gap-4">
        {PIPELINE.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span
              aria-hidden="true"
              className="bg-muted text-muted-foreground mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px]"
            >
              {i + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <h4 className="text-sm font-medium">{step.title}</h4>
              <p className="text-muted-foreground text-xs leading-relaxed">
                {step.body}
              </p>
            </div>
          </li>
        ))}
      </ol>

      <Separator />

      <div className="flex flex-col gap-3">
        <h4 className="font-mono text-[11px] tracking-widest uppercase">
          已知限制
        </h4>
        <dl className="flex flex-col gap-3">
          {LIMITS.map(([title, body]) => (
            <div key={title} className="flex flex-col gap-0.5">
              <dt className="text-sm font-medium">{title}</dt>
              <dd className="text-muted-foreground text-xs leading-relaxed">
                {body}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <Alert>
        <TriangleAlert />
        <AlertTitle>想要贴在游戏上的透明浮层？</AlertTitle>
        <AlertDescription>
          浏览器无法做到始终置顶的透明窗口，那需要 Electron 或 Tauri
          的桌面外壳。这套逻辑可以整体搬过去——先在网页版把角色和参数调顺，再套壳最省事。在那之前，把这个页面放到第二块屏幕或手机上当军师面板，其实相当好用。
        </AlertDescription>
      </Alert>
    </div>
  )
}
