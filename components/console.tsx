'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  EyeOff,
  PictureInPicture2,
  PlugZapIcon,
  Settings2,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CaptureStage } from '@/components/capture-stage'
import { CoachFeed } from '@/components/coach-feed'
import { PersonaLibrary } from '@/components/persona-library'
import { SettingsPanel } from '@/components/settings-panel'
import { ApiSettings } from '@/components/api-settings'
import { HowItWorks } from '@/components/how-it-works'
import { EnvironmentGate } from '@/components/environment-gate'
import { PetOverlay } from '@/components/pet-overlay'
import { useCapture, type SampledFrame } from '@/hooks/use-capture'
import { usePipOverlay } from '@/hooks/use-pip-overlay'
import { useLocalState } from '@/hooks/use-local-state'
import { DEFAULT_PERSONAS } from '@/lib/personas'
import {
  DEFAULT_API_CONFIG,
  DEFAULT_SETTINGS,
  DEFAULT_TTS_CONFIG,
} from '@/lib/models'
import { speak, speakWith, stopSpeaking } from '@/lib/speech'
import type {
  ApiConfig,
  CoachMessage,
  Observation,
  Persona,
  PanelStyle,
  Settings,
  TtsConfig,
} from '@/lib/types'

/** Frames the model can draw on for short-term visual memory. */
const FRAME_BUFFER_MAX = 5

/**
 * Hard ceiling on the readings kept in memory. Well above any sane send
 * window, but bounded so a marathon session cannot grow without limit.
 */
const OBSERVATION_LOG_MAX = 200

const DEFAULT_PANEL: PanelStyle = {
  opacity: 100,
  fontSize: 14,
  width: 380,
  height: 300,
}

/**
 * Personas are told to answer "PASS" when nothing is worth saying.
 * While tokens are still arriving we can't yet tell a PASS from a real reply
 * that happens to start with "P", so partial prefixes stay unrendered.
 */
function passState(text: string): 'maybe' | 'yes' | 'no' {
  const s = text.trim().toUpperCase()
  if (s.length === 0) return 'maybe'
  if (s.startsWith('PASS')) return 'yes'
  if ('PASS'.startsWith(s)) return 'maybe'
  return 'no'
}

let counter = 0
const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `uid-${Date.now()}-${counter++}`

export function Console() {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const { value: settings, patch: patchSettings } = useLocalState<Settings>(
    'copilot.settings',
    DEFAULT_SETTINGS,
  )
  const { value: personas, setValue: setPersonas } = useLocalState<Persona[]>(
    'copilot.personas',
    DEFAULT_PERSONAS,
  )
  const { value: activeId, setValue: setActiveId } = useLocalState<string>(
    'copilot.activePersona',
    DEFAULT_PERSONAS[0].id,
  )
  const { value: panel, patch: patchPanel } = useLocalState<PanelStyle>(
    'copilot.panel',
    DEFAULT_PANEL,
  )
  // Keeps the original storage key so an existing single-model setup carries
  // over as the vision leg, which is what it already was.
  const { value: visionApi, patch: patchVisionApi } = useLocalState<ApiConfig>(
    'copilot.api',
    DEFAULT_API_CONFIG,
  )
  const { value: textApi, patch: patchTextApi } = useLocalState<ApiConfig>(
    'copilot.api.text',
    DEFAULT_API_CONFIG,
  )
  const { value: tts, patch: patchTts } = useLocalState<TtsConfig>(
    'copilot.tts',
    DEFAULT_TTS_CONFIG,
  )

  const [messages, setMessages] = useState<CoachMessage[]>([])
  const [busy, setBusy] = useState(false)
  const [autoSpeak, setAutoSpeak] = useState(true)

  // The always-on-top companion window that floats over the game.
  const pip = usePipOverlay({ width: 340, height: 430 })

  const frameBuffer = useRef<SampledFrame[]>([])
  const inFlight = useRef(false)
  const autoSpeakRef = useRef(autoSpeak)
  autoSpeakRef.current = autoSpeak
  // Read inside the request without making it a dependency.
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const visionApiRef = useRef(visionApi)
  visionApiRef.current = visionApi
  const textApiRef = useRef(textApi)
  textApiRef.current = textApi
  const ttsRef = useRef(tts)
  ttsRef.current = tts
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  /**
   * The running log of vision readings. Plain text, so a long window here is
   * cheap — this is what lets the dialogue model remember far more than the
   * handful of frames a single-model setup can hold.
   */
  const observations = useRef<Observation[]>([])

  const activePersona =
    personas.find((p) => p.id === activeId) ?? personas[0] ?? DEFAULT_PERSONAS[0]
  const personaRef = useRef(activePersona)
  personaRef.current = activePersona

  /** One round-trip to the model, streamed into a single transcript line. */
  const runRequest = useCallback(
    async (frames: SampledFrame[], question?: string) => {
      if (inFlight.current || frames.length === 0) return
      inFlight.current = true
      setBusy(true)

      const id = uid()
      const newest = frames[frames.length - 1]
      setMessages((prev) => [
        ...prev,
        {
          id,
          role: 'ai',
          text: '',
          at: Date.now(),
          streaming: true,
          thumb: newest.dataUrl,
        },
      ])

      let full = ''
      try {
        const s = settingsRef.current
        const response = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mode: s.pipelineMode,
            model: s.model,
            textModel: s.textModel,
            visionApi: visionApiRef.current,
            textApi: textApiRef.current,
            persona: personaRef.current.prompt,
            gameContext: s.gameContext,
            brevity: s.brevity,
            frames: frames.map((f) => f.base64),
            question,
            observations: observations.current.slice(-s.observationMemory),
            history: messagesRef.current
              .filter((m) => m.role !== 'system' && m.text.trim())
              .slice(-8)
              .map((m) => ({ role: m.role as 'ai' | 'you', text: m.text })),
          }),
        })

        if (!response.ok || !response.body) {
          throw new Error((await response.text()) || '模型请求失败')
        }

        // Stage one's reading rides back on a header, so it is available
        // before a single dialogue token has arrived.
        const seen = response.headers.get('x-observation')
        const observation = seen ? decodeURIComponent(seen) : ''
        if (observation && observation !== '无有效信息') {
          observations.current = [
            ...observations.current,
            { id: uid(), text: observation, at: Date.now() },
          ].slice(-OBSERVATION_LOG_MAX)
          if (settingsRef.current.showObservations) {
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, observation } : m)),
            )
          }
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          full += decoder.decode(value, { stream: true })
          if (passState(full) === 'no') {
            setMessages((prev) =>
              prev.map((m) => (m.id === id ? { ...m, text: full } : m)),
            )
          }
        }

        if (passState(full) !== 'no') {
          // Nothing worth saying. Normally the line disappears so the panel
          // stays quiet, but while tuning it is useful to see what was read
          // and still passed over.
          setMessages((prev) =>
            settingsRef.current.showObservations && observation
              ? prev.map((m) =>
                  m.id === id
                    ? {
                        ...m,
                        role: 'system' as const,
                        text: '（看到了，但没什么要说的）',
                        streaming: false,
                      }
                    : m,
                )
              : prev.filter((m) => m.id !== id),
          )
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === id ? { ...m, text: full.trim(), streaming: false } : m,
            ),
          )
          if (settingsRef.current.voiceEnabled) {
            // Hosted voices can fail (bad voice id, no quota). Falling back to
            // the built-in engine keeps the line audible either way.
            void speakWith(
              full.trim(),
              ttsRef.current,
              settingsRef.current.voiceURI,
              settingsRef.current.voiceRate,
            ).catch((err: unknown) => {
              const detail = err instanceof Error ? err.message : '语音播报失败'
              console.log('[v0] tts failed:', detail)
              setMessages((prev) => [
                ...prev,
                {
                  id: uid(),
                  role: 'system',
                  text: `语音播报失败，已切回系统语音：${detail}`,
                  at: Date.now(),
                },
              ])
              speak(
                full.trim(),
                settingsRef.current.voiceURI,
                settingsRef.current.voiceRate,
              )
            })
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : '未知错误'
        console.log('[v0] request failed:', message)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id
              ? { ...m, role: 'system', text: `出错了：${message}`, streaming: false, thumb: undefined }
              : m,
          ),
        )
      } finally {
        inFlight.current = false
        setBusy(false)
      }
    },
    [],
  )

  const handleFrame = useCallback(
    (frame: SampledFrame) => {
      frameBuffer.current = [...frameBuffer.current, frame].slice(
        -FRAME_BUFFER_MAX,
      )
      if (!autoSpeakRef.current) return
      const memory = settingsRef.current.frameMemory
      void runRequest(frameBuffer.current.slice(-memory))
    },
    [runRequest],
  )

  const capture = useCapture({
    intervalSec: settings.intervalSec,
    frameWidth: settings.frameWidth,
    changeThreshold: settings.changeThreshold,
    // Re-check a static scene every couple of minutes so a stuck player
    // still gets a nudge without paying for constant polling.
    heartbeatSec: 120,
    onFrame: handleFrame,
    canSend: () => !inFlight.current,
  })

  /** A typed question always looks at the current frame, change or not. */
  const handleAsk = useCallback(
    (question: string) => {
      const dataUrl = capture.grabFrame()
      if (dataUrl) {
        frameBuffer.current = [
          ...frameBuffer.current,
          {
            dataUrl,
            base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
            changeScore: 0,
            at: Date.now(),
          },
        ].slice(-FRAME_BUFFER_MAX)
      }
      setMessages((prev) => [
        ...prev,
        { id: uid(), role: 'you', text: question, at: Date.now() },
      ])
      void runRequest(
        frameBuffer.current.slice(-settingsRef.current.frameMemory),
        question,
      )
    },
    [capture, runRequest],
  )

  const handleStop = useCallback(() => {
    capture.stop()
    stopSpeaking()
    frameBuffer.current = []
    // The readings describe a session that just ended; carrying them into the
    // next one would have the persona talking about a screen that is gone.
    observations.current = []
  }, [capture])

  const patchPersona = useCallback(
    (id: string, patch: Partial<Persona>) => {
      setPersonas((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      )
    },
    [setPersonas],
  )

  const createPersona = useCallback(() => {
    const id = uid()
    setPersonas((prev) => [
      ...prev,
      {
        id,
        name: '新角色',
        tagline: '',
        prompt: '你是……\n\n性格：\n\n说话方式：\n\n优先关注：',
      },
    ])
    setActiveId(id)
  }, [setPersonas, setActiveId])

  const duplicatePersona = useCallback(
    (id: string) => {
      const source = personas.find((p) => p.id === id)
      if (!source) return
      const newId = uid()
      setPersonas((prev) => [
        ...prev,
        {
          ...source,
          id: newId,
          name: `${source.name} 副本`,
          builtIn: false,
        },
      ])
      setActiveId(newId)
    },
    [personas, setPersonas, setActiveId],
  )

  const deletePersona = useCallback(
    (id: string) => {
      setPersonas((prev) => {
        const next = prev.filter((p) => p.id !== id)
        return next.length > 0 ? next : DEFAULT_PERSONAS
      })
      setActiveId(DEFAULT_PERSONAS[0].id)
    },
    [setPersonas, setActiveId],
  )

  const estimatedRpm = useMemo(
    () => Math.round(60 / Math.max(1, settings.intervalSec)),
    [settings.intervalSec],
  )

  const live = capture.status === 'live'

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-7xl flex-col gap-4 p-3 sm:p-5">
      {/* Console header */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="truncate text-base font-semibold tracking-tight sm:text-lg">
            副驾控制台
          </h1>
          <p className="text-muted-foreground flex items-center gap-1.5 font-mono text-[10px] tracking-wide">
            <EyeOff className="size-3 shrink-0" />
            只有你选中的那个窗口会被看到
          </p>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Badge
            variant={live ? 'default' : 'secondary'}
            className="shrink-0 font-mono text-[10px]"
          >
            {live ? '运行中' : '待机'}
          </Badge>

          <Button
            variant={mounted && pip.pipWindow ? 'default' : 'outline'}
            size="sm"
            className="shrink-0"
            disabled={!mounted || !pip.supported}
            title={
              mounted && pip.supported
                ? '打开一个始终置顶的桌面悬浮窗'
                : '需要桌面版 Chrome 或 Edge 116 以上，且不能在 iframe 预览里使用'
            }
            onClick={() => (pip.pipWindow ? pip.close() : pip.open())}
          >
            <PictureInPicture2 data-icon="inline-start" />
            <span className="hidden sm:inline">
              {mounted && pip.pipWindow ? '收回副驾' : '放出副驾'}
            </span>
          </Button>

          <Dialog>
            <DialogTrigger
              render={<Button variant="outline" size="sm" className="shrink-0" />}
            >
              <Settings2 data-icon="inline-start" />
              <span className="hidden sm:inline">设置</span>
            </DialogTrigger>
            <DialogContent className="max-h-[85svh] gap-0 overflow-hidden p-0 sm:max-w-2xl">
              <DialogHeader className="border-border border-b p-4">
                <DialogTitle>控制台设置</DialogTitle>
                <DialogDescription>
                  角色、抽帧参数和语音都保存在这台电脑上，不会上传。
                </DialogDescription>
              </DialogHeader>
              <Tabs defaultValue="persona" className="min-h-0 gap-0">
                <TabsList className="mx-4 mt-4">
                  <TabsTrigger value="persona">
                    <UserRound data-icon="inline-start" />
                    角色
                  </TabsTrigger>
                  <TabsTrigger value="api">
                    <PlugZapIcon data-icon="inline-start" />
                    接口
                  </TabsTrigger>
                  <TabsTrigger value="tuning">
                    <SlidersHorizontal data-icon="inline-start" />
                    参数
                  </TabsTrigger>
                  <TabsTrigger value="about">原理</TabsTrigger>
                </TabsList>
                <div className="max-h-[60svh] overflow-y-auto p-4">
                  <TabsContent value="persona">
                    <PersonaLibrary
                      personas={personas}
                      activeId={activePersona.id}
                      onSelect={setActiveId}
                      onPatch={patchPersona}
                      onCreate={createPersona}
                      onDuplicate={duplicatePersona}
                      onDelete={deletePersona}
                    />
                  </TabsContent>
                  <TabsContent value="api">
                    <ApiSettings
                      visionApi={visionApi}
                      onPatchVisionApi={patchVisionApi}
                      textApi={textApi}
                      onPatchTextApi={patchTextApi}
                      tts={tts}
                      onPatchTts={patchTts}
                      settings={settings}
                      onPatchSettings={patchSettings}
                    />
                  </TabsContent>
                  <TabsContent value="tuning">
                    <SettingsPanel
                      settings={settings}
                      onPatch={patchSettings}
                      estimatedRpm={estimatedRpm}
                    />
                  </TabsContent>
                  <TabsContent value="about">
                    <HowItWorks />
                  </TabsContent>
                </div>
              </Tabs>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <EnvironmentGate />

      {/* Rendered through a portal into the always-on-top companion window. */}
      {pip.pipWindow && (
        <PetOverlay
          pipWindow={pip.pipWindow}
          personaName={activePersona.name}
          messages={messages}
          busy={busy}
          autoSpeak={autoSpeak}
          onAutoSpeakChange={setAutoSpeak}
          voiceEnabled={settings.voiceEnabled}
          onVoiceToggle={() => {
            if (settings.voiceEnabled) stopSpeaking()
            patchSettings({ voiceEnabled: !settings.voiceEnabled })
          }}
          onAsk={handleAsk}
          canAsk={live}
        />
      )}

      {/* Two instruments side by side on desktop, stacked on a phone. */}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
        <CaptureStage
          videoRef={capture.videoRef}
          status={capture.status}
          error={capture.error}
          surface={capture.surface}
          changeScore={capture.changeScore}
          threshold={settings.changeThreshold}
          sampleCount={capture.sampleCount}
          sentCount={capture.sentCount}
          resolution={capture.resolution}
          onStart={capture.start}
          onStop={handleStop}
        />

        <CoachFeed
          personaName={activePersona.name}
          messages={messages}
          busy={busy}
          autoSpeak={autoSpeak}
          onAutoSpeakChange={setAutoSpeak}
          voiceEnabled={settings.voiceEnabled}
          onVoiceToggle={() => {
            if (settings.voiceEnabled) stopSpeaking()
            patchSettings({ voiceEnabled: !settings.voiceEnabled })
          }}
          panel={panel}
          onPanelChange={patchPanel}
          onAsk={handleAsk}
          onClear={() => setMessages([])}
          canAsk={live}
        />
      </div>
    </div>
  )
}