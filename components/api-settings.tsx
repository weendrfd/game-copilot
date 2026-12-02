'use client'

import { useState } from 'react'
import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  MessageSquareIcon,
  PlugZapIcon,
  ScanEyeIcon,
  TriangleAlertIcon,
  Volume2Icon,
  XIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { Slider } from '@/components/ui/slider'
import {
  ENDPOINT_PRESETS,
  TEXT_MODELS,
  TTS_PRESETS,
  VISION_MODELS,
} from '@/lib/models'
import { speakRemote } from '@/lib/speech'
import type {
  ApiConfig,
  ApiRole,
  Settings,
  TtsConfig,
} from '@/lib/types'

type Props = {
  visionApi: ApiConfig
  onPatchVisionApi: (patch: Partial<ApiConfig>) => void
  textApi: ApiConfig
  onPatchTextApi: (patch: Partial<ApiConfig>) => void
  tts: TtsConfig
  onPatchTts: (patch: Partial<TtsConfig>) => void
  settings: Settings
  onPatchSettings: (patch: Partial<Settings>) => void
}

type TestState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'ok'; ms: number; reply: string }
  // The connection worked but the answer was ambiguous. Distinct from 'fail'
  // so a wording difference doesn't look like a broken setup.
  | { kind: 'warn'; ms: number; reply: string; note: string }
  | { kind: 'fail'; error: string }

export function ApiSettings({
  visionApi,
  onPatchVisionApi,
  textApi,
  onPatchTextApi,
  tts,
  onPatchTts,
  settings,
  onPatchSettings,
}: Props) {
  const dual = settings.pipelineMode === 'dual'

  return (
    <div className="flex flex-col gap-6">
      <Field>
        <FieldLabel>工作方式</FieldLabel>
        <ToggleGroup
          value={[settings.pipelineMode]}
          onValueChange={(v) => {
            const next = v[0]
            if (next === 'single' || next === 'dual') {
              onPatchSettings({ pipelineMode: next })
            }
          }}
          spacing={2}
        >
          <ToggleGroupItem value="dual">双模型</ToggleGroupItem>
          <ToggleGroupItem value="single">单模型</ToggleGroupItem>
        </ToggleGroup>
        <FieldDescription>
          {dual
            ? '视觉模型把画面翻译成文字记录，文字模型读记录跟你对话。每帧只计费一次，记忆能到几十条。'
            : '一个模型同时看图和说话。配置简单，但每次追问都会重发最近几帧，图片费用翻倍。'}
        </FieldDescription>
      </Field>

      <Separator />

      <ModelLeg
        role="vision"
        icon={<ScanEyeIcon className="size-4" />}
        title="视觉模型"
        subtitle={
          dual
            ? '只负责把画面变成文字，不参与对话。可以选便宜快的。'
            : '同时负责看图和对话。'
        }
        api={visionApi}
        onPatch={onPatchVisionApi}
        gatewayModel={settings.model}
        onGatewayModel={(id) => onPatchSettings({ model: id })}
        gatewayOptions={VISION_MODELS}
        presets={ENDPOINT_PRESETS}
        envHint="CUSTOM_API_KEY"
        modelHint="必须是能看图的模型。纯文本模型不会报错，但会完全忽略画面。"
      />

      {dual ? (
        <>
          <Separator />
          <ModelLeg
            role="text"
            icon={<MessageSquareIcon className="size-4" />}
            title="文字模型"
            subtitle="负责角色扮演和对话。看不到画面，只读视觉模型的文字记录。"
            api={textApi}
            onPatch={onPatchTextApi}
            gatewayModel={settings.textModel}
            onGatewayModel={(id) => onPatchSettings({ textModel: id })}
            gatewayOptions={TEXT_MODELS}
            presets={ENDPOINT_PRESETS}
            envHint="TEXT_API_KEY"
            modelHint="不需要支持图片，任何对话模型都可以。语感好的模型角色扮演更稳。"
          />
        </>
      ) : null}

      <Separator />

      <VoiceLeg
        tts={tts}
        onPatch={onPatchTts}
        settings={settings}
        onPatchSettings={onPatchSettings}
      />
    </div>
  )
}

// ---------------------------------------------------------------- model leg

type LegProps = {
  role: ApiRole
  icon: React.ReactNode
  title: string
  subtitle: string
  api: ApiConfig
  onPatch: (patch: Partial<ApiConfig>) => void
  gatewayModel: string
  onGatewayModel: (id: string) => void
  gatewayOptions: readonly { id: string; label: string; note: string }[]
  presets: readonly { label: string; baseURL: string; model: string }[]
  envHint: string
  modelHint: string
}

function ModelLeg({
  role,
  icon,
  title,
  subtitle,
  api,
  onPatch,
  gatewayModel,
  onGatewayModel,
  gatewayOptions,
  presets,
  envHint,
  modelHint,
}: LegProps) {
  const [showKey, setShowKey] = useState(false)
  const [test, setTest] = useState<TestState>({ kind: 'idle' })
  const custom = api.provider === 'custom'
  const id = `${role}-`

  async function runTest() {
    setTest({ kind: 'running' })
    try {
      const res = await fetch('/api/test-connection', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...api, role, gatewayModel }),
      })
      const data = (await res.json()) as {
        ok: boolean
        warn?: boolean
        ms?: number
        reply?: string
        error?: string
      }
      if (data.ok && data.warn) {
        setTest({
          kind: 'warn',
          ms: data.ms ?? 0,
          reply: data.reply ?? '',
          note: data.error ?? '',
        })
      } else {
        setTest(
          data.ok
            ? { kind: 'ok', ms: data.ms ?? 0, reply: data.reply ?? '' }
            : { kind: 'fail', error: data.error ?? '未知错误' },
        )
      }
    } catch (err) {
      setTest({
        kind: 'fail',
        error: err instanceof Error ? err.message : '请求失败',
      })
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="text-primary">{icon}</span>
          <h3 className="text-sm font-semibold">{title}</h3>
          <Badge variant="secondary" className="ml-auto font-mono text-[10px]">
            {custom ? '自定义' : '内置网关'}
          </Badge>
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">
          {subtitle}
        </p>
      </header>

      <ToggleGroup
        value={[api.provider]}
        onValueChange={(v) => {
          const next = v[0]
          if (next === 'gateway' || next === 'custom') {
            onPatch({ provider: next })
            setTest({ kind: 'idle' })
          }
        }}
        spacing={2}
      >
        <ToggleGroupItem value="gateway">内置网关</ToggleGroupItem>
        <ToggleGroupItem value="custom">我自己的接口</ToggleGroupItem>
      </ToggleGroup>

      {custom ? (
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`${id}preset`}>快速填入</FieldLabel>
            <Select
              value=""
              onValueChange={(v) => {
                const preset = presets.find((p) => p.label === v)
                if (!preset) return
                onPatch({ baseURL: preset.baseURL, customModel: preset.model })
                setTest({ kind: 'idle' })
              }}
            >
              <SelectTrigger id={`${id}preset`}>
                <SelectValue placeholder="选一个常见服务商…" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {presets.map((p) => (
                    <SelectItem key={p.label} value={p.label}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor={`${id}baseurl`}>API 地址</FieldLabel>
            <Input
              id={`${id}baseurl`}
              value={api.baseURL}
              onChange={(e) => {
                onPatch({ baseURL: e.target.value })
                setTest({ kind: 'idle' })
              }}
              placeholder="https://api.openai.com/v1"
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-xs"
            />
            <FieldDescription>
              OpenAI 兼容格式的根地址，绝大多数要以 /v1 结尾。不要带
              /chat/completions。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor={`${id}apikey`}>密钥</FieldLabel>
            <div className="flex items-center gap-2">
              <Input
                id={`${id}apikey`}
                type={showKey ? 'text' : 'password'}
                value={api.apiKey}
                onChange={(e) => {
                  onPatch({ apiKey: e.target.value })
                  setTest({ kind: 'idle' })
                }}
                placeholder={`留空则读取服务端 ${envHint}`}
                spellCheck={false}
                autoComplete="off"
                className="font-mono text-xs"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? '隐藏密钥' : '显示密钥'}
              >
                {showKey ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
            </div>
            <FieldDescription>
              存在这台电脑的浏览器里。本机模型（Ollama / LM Studio）可以留空。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor={`${id}model`}>模型名称</FieldLabel>
            <Input
              id={`${id}model`}
              value={api.customModel}
              onChange={(e) => {
                onPatch({ customModel: e.target.value })
                setTest({ kind: 'idle' })
              }}
              placeholder={role === 'vision' ? 'gpt-4o-mini' : 'gpt-4o-mini'}
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-xs"
            />
            <FieldDescription>{modelHint}</FieldDescription>
          </Field>
        </FieldGroup>
      ) : (
        <Field>
          <FieldLabel htmlFor={`${id}gateway`}>模型</FieldLabel>
          <Select
            value={gatewayModel}
            onValueChange={(v) => {
              onGatewayModel(String(v))
              setTest({ kind: 'idle' })
            }}
          >
            <SelectTrigger id={`${id}gateway`}>
              <SelectValue placeholder="选择模型" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {gatewayOptions.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <FieldDescription>
            {gatewayOptions.find((m) => m.id === gatewayModel)?.note}
          </FieldDescription>
        </Field>
      )}

      <div className="flex flex-col gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={runTest}
          disabled={test.kind === 'running'}
        >
          {test.kind === 'running' ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <PlugZapIcon data-icon="inline-start" />
          )}
          {test.kind === 'running' ? '正在测试…' : '测试这条链路'}
        </Button>

        {test.kind === 'ok' ? (
          <Alert>
            <CheckIcon />
            <AlertTitle>连接成功 · {test.ms}ms</AlertTitle>
            <AlertDescription>
              {role === 'vision'
                ? `模型能读图，回复：「${test.reply}」。`
                : `模型响应正常，回复：「${test.reply}」。`}
            </AlertDescription>
          </Alert>
        ) : null}

        {test.kind === 'warn' ? (
          <Alert>
            <TriangleAlertIcon />
            <AlertTitle>连接正常 · {test.ms}ms · 回答需人工确认</AlertTitle>
            <AlertDescription>
              模型回复：「{test.reply}」。{test.note}
            </AlertDescription>
          </Alert>
        ) : null}

        {test.kind === 'fail' ? (
          <Alert variant="destructive">
            <XIcon />
            <AlertTitle>连接失败</AlertTitle>
            <AlertDescription>{test.error}</AlertDescription>
          </Alert>
        ) : null}

        <p className="text-muted-foreground text-xs leading-relaxed">
          {role === 'vision'
            ? '发一张 64×64 的纯红色图片问它是什么颜色，用最小代价确认地址通、密钥有效、模型真的能看图。'
            : '发一句极短的文字，确认地址通、密钥有效。不测图片能力。'}
        </p>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- voice leg

type VoiceProps = {
  tts: TtsConfig
  onPatch: (patch: Partial<TtsConfig>) => void
  settings: Settings
  onPatchSettings: (patch: Partial<Settings>) => void
}

function VoiceLeg({ tts, onPatch, settings, onPatchSettings }: VoiceProps) {
  const [showKey, setShowKey] = useState(false)
  const [test, setTest] = useState<TestState>({ kind: 'idle' })
  const custom = tts.provider === 'custom'

  async function runTest() {
    setTest({ kind: 'running' })
    const started = Date.now()
    try {
      await speakRemote('测试成功，我可以开始给你报点了。', tts)
      setTest({ kind: 'ok', ms: Date.now() - started, reply: '' })
    } catch (err) {
      setTest({
        kind: 'fail',
        error: err instanceof Error ? err.message : '语音合成失败',
      })
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="text-primary">
            <Volume2Icon className="size-4" />
          </span>
          <h3 className="text-sm font-semibold">语音模型</h3>
          <Badge variant="secondary" className="ml-auto font-mono text-[10px]">
            {custom ? '自定义' : '系统内置'}
          </Badge>
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">
          把 AI 的回复读出来。文字面板始终可用，语音是叠加的。
        </p>
      </header>

      <ToggleGroup
        value={[tts.provider]}
        onValueChange={(v) => {
          const next = v[0]
          if (next === 'browser' || next === 'custom') {
            onPatch({ provider: next })
            setTest({ kind: 'idle' })
          }
        }}
        spacing={2}
      >
        <ToggleGroupItem value="browser">系统语音</ToggleGroupItem>
        <ToggleGroupItem value="custom">我自己的接口</ToggleGroupItem>
      </ToggleGroup>

      {custom ? (
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="tts-preset">快速填入</FieldLabel>
            <Select
              value=""
              onValueChange={(v) => {
                const preset = TTS_PRESETS.find((p) => p.label === v)
                if (!preset) return
                onPatch({
                  baseURL: preset.baseURL,
                  model: preset.model,
                  voice: preset.voice,
                })
                setTest({ kind: 'idle' })
              }}
            >
              <SelectTrigger id="tts-preset">
                <SelectValue placeholder="选一个语音服务商…" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {TTS_PRESETS.map((p) => (
                    <SelectItem key={p.label} value={p.label}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>
              {TTS_PRESETS.find((p) => p.baseURL === tts.baseURL)?.note ??
                '这些服务商都提供 OpenAI 兼容的 /audio/speech 接口。'}
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="tts-baseurl">API 地址</FieldLabel>
            <Input
              id="tts-baseurl"
              value={tts.baseURL}
              onChange={(e) => {
                onPatch({ baseURL: e.target.value })
                setTest({ kind: 'idle' })
              }}
              placeholder="https://api.openai.com/v1"
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-xs"
            />
            <FieldDescription>
              会向这个地址下的 /audio/speech 发请求，填到 /v1 就停。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="tts-apikey">密钥</FieldLabel>
            <div className="flex items-center gap-2">
              <Input
                id="tts-apikey"
                type={showKey ? 'text' : 'password'}
                value={tts.apiKey}
                onChange={(e) => {
                  onPatch({ apiKey: e.target.value })
                  setTest({ kind: 'idle' })
                }}
                placeholder="留空则读取服务端 TTS_API_KEY"
                spellCheck={false}
                autoComplete="off"
                className="font-mono text-xs"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? '隐藏密钥' : '显示密钥'}
              >
                {showKey ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
            </div>
          </Field>

          <Field>
            <FieldLabel htmlFor="tts-model">语音模型</FieldLabel>
            <Input
              id="tts-model"
              value={tts.model}
              onChange={(e) => {
                onPatch({ model: e.target.value })
                setTest({ kind: 'idle' })
              }}
              placeholder="gpt-4o-mini-tts"
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-xs"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="tts-voice">声音</FieldLabel>
            <Input
              id="tts-voice"
              value={tts.voice}
              onChange={(e) => {
                onPatch({ voice: e.target.value })
                setTest({ kind: 'idle' })
              }}
              placeholder="nova"
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-xs"
            />
            <FieldDescription>
              声音 id 各家写法不同。有些服务商要求带模型前缀，比如
              CosyVoice2-0.5B:alex。填错通常报 400。
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="tts-speed">
              语速 · {tts.speed.toFixed(2)}×
            </FieldLabel>
            <Slider
              id="tts-speed"
              value={[tts.speed]}
              min={0.5}
              max={2}
              step={0.05}
              onValueChange={(v) => {
                const next = Array.isArray(v) ? v[0] : v
                onPatch({ speed: next })
              }}
            />
          </Field>
        </FieldGroup>
      ) : (
        <Field>
          <FieldDescription>
            使用操作系统自带的语音引擎。完全免费、没有网络延迟、朗读内容不出本机。具体音色在「参数」页里选，取决于你系统装了哪些中文语音包。
          </FieldDescription>
        </Field>
      )}

      <Field orientation="horizontal">
        <FieldLabel htmlFor="tts-enabled">开启语音播报</FieldLabel>
        <ToggleGroup
          id="tts-enabled"
          value={[settings.voiceEnabled ? 'on' : 'off']}
          onValueChange={(v) => {
            const next = v[0]
            if (next) onPatchSettings({ voiceEnabled: next === 'on' })
          }}
          spacing={2}
        >
          <ToggleGroupItem value="on">开</ToggleGroupItem>
          <ToggleGroupItem value="off">关</ToggleGroupItem>
        </ToggleGroup>
      </Field>

      {custom ? (
        <div className="flex flex-col gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={runTest}
            disabled={test.kind === 'running'}
          >
            {test.kind === 'running' ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <Volume2Icon data-icon="inline-start" />
            )}
            {test.kind === 'running' ? '正在合成…' : '试听一句'}
          </Button>

          {test.kind === 'ok' ? (
            <Alert>
              <CheckIcon />
              <AlertTitle>合成成功 · {test.ms}ms</AlertTitle>
              <AlertDescription>
                如果没听到声音，检查系统音量和浏览器标签页是否被静音。
              </AlertDescription>
            </Alert>
          ) : null}

          {test.kind === 'fail' ? (
            <Alert variant="destructive">
              <XIcon />
              <AlertTitle>合成失败</AlertTitle>
              <AlertDescription>{test.error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
