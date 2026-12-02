'use client'

import { useEffect, useState } from 'react'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Separator } from '@/components/ui/separator'
import { listVoices, onVoicesReady, speechSupported } from '@/lib/speech'
import type { Settings } from '@/lib/types'

type Props = {
  settings: Settings
  onPatch: (patch: Partial<Settings>) => void
  /** Estimated requests per minute at the current settings. */
  estimatedRpm: number
}

function Readout({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-primary ml-auto font-mono text-[11px] tabular">
      {children}
    </span>
  )
}

export function SettingsPanel({ settings, onPatch, estimatedRpm }: Props) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])

  // Chrome populates the voice list asynchronously after first access.
  useEffect(() => {
    if (!speechSupported()) return
    const read = () => setVoices(listVoices())
    read()
    return onVoicesReady(read)
  }, [])

  return (
    <div className="flex flex-col gap-5">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="context">游戏背景（可选）</FieldLabel>
          <Textarea
            id="context"
            value={settings.gameContext}
            onChange={(e) => onPatch({ gameContext: e.target.value })}
            rows={3}
            placeholder="例：我在玩《星际拓荒》，第一次玩，目标是找到量子月亮。别剧透主线。"
            className="resize-y text-sm"
          />
          <FieldDescription>
            模型只能看到画面，不知道游戏叫什么。写在这里能大幅提升判断准确度。
          </FieldDescription>
        </Field>
      </FieldGroup>

      <Separator />

      <div className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between">
          <h3 className="font-mono text-[11px] tracking-widest uppercase">
            抽帧策略
          </h3>
          <span className="text-muted-foreground font-mono text-[11px] tabular">
            约 {estimatedRpm} 次请求/分钟
          </span>
        </div>

        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="interval">
              采样间隔
              <Readout>{settings.intervalSec}s</Readout>
            </FieldLabel>
            <Slider
              id="interval"
              min={1}
              max={15}
              step={1}
              value={settings.intervalSec}
              onValueChange={(v) => onPatch({ intervalSec: v as number })}
            />
            <FieldDescription>
              每隔多久看一眼画面。回合制可以放到 8-15 秒，动作类 1-3 秒。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="threshold">
              变化阈值
              <Readout>{settings.changeThreshold}</Readout>
            </FieldLabel>
            <Slider
              id="threshold"
              min={0}
              max={40}
              step={1}
              value={settings.changeThreshold}
              onValueChange={(v) => onPatch({ changeThreshold: v as number })}
            />
            <FieldDescription>
              画面变化低于这个值就跳过，不花钱。调到 0 表示每次都发。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="memory">
              短期记忆
              <Readout>{settings.frameMemory} 帧</Readout>
            </FieldLabel>
            <Slider
              id="memory"
              min={1}
              max={5}
              step={1}
              value={settings.frameMemory}
              onValueChange={(v) => onPatch({ frameMemory: v as number })}
            />
            <FieldDescription>
              一次发送最近几帧。多发几帧模型才能理解「刚刚发生了什么」，但成本同比增加。
            </FieldDescription>
          </Field>

          {settings.pipelineMode === 'dual' ? (
            <>
              <Field>
                <FieldLabel htmlFor="obs-memory">
                  长期记忆
                  <Readout>{settings.observationMemory} 条</Readout>
                </FieldLabel>
                <Slider
                  id="obs-memory"
                  min={5}
                  max={100}
                  step={5}
                  value={settings.observationMemory}
                  onValueChange={(v) =>
                    onPatch({ observationMemory: v as number })
                  }
                />
                <FieldDescription>
                  文字模型能看到多少条历史画面记录。这些是纯文本，比多发几帧便宜得多，所以可以放心开大。
                </FieldDescription>
              </Field>

              <Field orientation="horizontal">
                <FieldLabel htmlFor="show-obs">显示画面记录</FieldLabel>
                <Switch
                  id="show-obs"
                  checked={settings.showObservations}
                  onCheckedChange={(v) => onPatch({ showObservations: v })}
                />
                <FieldDescription>
                  在每句回复上方显示视觉模型读到的原始内容。调参时用来判断是「没看清」还是「看清了但判断错」。
                </FieldDescription>
              </Field>
            </>
          ) : null}

          <Field>
            <FieldLabel>画面精度</FieldLabel>
            <ToggleGroup
              value={[String(settings.frameWidth)]}
              onValueChange={(v) => {
                const next = Number(v[0])
                if (next) onPatch({ frameWidth: next })
              }}
              spacing={2}
            >
              {[
                [512, '省钱'],
                [768, '均衡'],
                [1024, '看清小字'],
              ].map(([width, label]) => (
                <ToggleGroupItem key={width} value={String(width)}>
                  {label}
                  <span className="text-muted-foreground ml-1.5 font-mono text-[10px]">
                    {width}px
                  </span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldDescription>
              越大越能读清界面上的数字和文字，但费用和延迟也越高。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="brevity">
              回复长度上限
              <Readout>{settings.brevity} 字</Readout>
            </FieldLabel>
            <Slider
              id="brevity"
              min={40}
              max={400}
              step={20}
              value={settings.brevity}
              onValueChange={(v) => onPatch({ brevity: v as number })}
            />
          </Field>
        </FieldGroup>
      </div>

      <Separator />

      <div className="flex flex-col gap-4">
        <h3 className="font-mono text-[11px] tracking-widest uppercase">
          语音播报
        </h3>

        {!speechSupported() ? (
          <p className="text-muted-foreground text-xs leading-relaxed">
            当前浏览器不支持语音合成。
          </p>
        ) : (
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldLabel htmlFor="voice-on">朗读 AI 的话</FieldLabel>
              <Switch
                id="voice-on"
                checked={settings.voiceEnabled}
                onCheckedChange={(v) => onPatch({ voiceEnabled: v })}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="voice">语音</FieldLabel>
              <Select
                value={settings.voiceURI}
                onValueChange={(v) => onPatch({ voiceURI: String(v) })}
              >
                <SelectTrigger id="voice">
                  <SelectValue placeholder="使用系统默认" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {voices.map((v) => (
                      <SelectItem key={v.voiceURI} value={v.voiceURI}>
                        {v.name} · {v.lang}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <FieldDescription>
                这里列出的是你系统里装的语音，不联网、不外传。想要更自然的音色可以在
                操作系统里安装额外语音包。
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="rate">
                语速
                <Readout>{settings.voiceRate.toFixed(2)}×</Readout>
              </FieldLabel>
              <Slider
                id="rate"
                min={0.6}
                max={2}
                step={0.05}
                value={settings.voiceRate}
                onValueChange={(v) => onPatch({ voiceRate: v as number })}
              />
            </Field>
          </FieldGroup>
        )}
      </div>
    </div>
  )
}
