import {
  generateText,
  streamText,
  type LanguageModel,
  type ModelMessage,
  type UserModelMessage,
} from 'ai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { BEHAVIOUR_RULES } from '@/lib/personas'
import type { ApiConfig, PipelineMode } from '@/lib/types'

export const maxDuration = 60

/**
 * Turns one leg's API settings into a model instance.
 *
 * The key can come from the browser (typed into the settings panel) or from
 * the server's own env file. Env wins when the panel is left blank, which is
 * the safer setup for a machine you share. Vision and text legs read
 * different env vars so they can point at different providers.
 */
function resolveModel(
  api: ApiConfig | undefined,
  gatewayModel: string,
  envKey: string,
  label: string,
): LanguageModel {
  if (api?.provider !== 'custom') return gatewayModel

  const baseURL = api.baseURL?.trim()
  if (!baseURL) throw new Error(`${label}需要填写 API 地址`)

  const modelId = api.customModel?.trim()
  if (!modelId) throw new Error(`${label}需要填写模型名称`)

  const apiKey = api.apiKey?.trim() || process.env[envKey] || ''

  return createOpenAICompatible({
    name: 'custom',
    baseURL,
    // Local runtimes like Ollama accept any value here, including none.
    ...(apiKey ? { apiKey } : {}),
  })(modelId)
}

/**
 * Stage one of the dual pipeline. Deliberately has no persona and gives no
 * advice: mixing the two makes the model spend its short output budget on
 * flavour instead of facts, and the facts are what stage two needs.
 */
const OBSERVER_PROMPT = `你是一个游戏画面观察器。你的唯一工作是把画面变成简短的客观事实记录。

规则：
- 只写你确实看到的东西。看不清就不写，绝不猜测、绝不补全。
- 不给建议、不做评价、不扮演任何角色、不和玩家对话。
- 优先记录会变化的状态：血量/魔法/资源数值、角色与敌人位置、正在进行的动作、弹窗与提示文字、可交互目标、冷却状态。
- 界面上的文字按原文抄录，这是最有价值的信息。
- 如果给了多帧，重点写出帧之间发生的变化。
- 全部写成一段，不用列表，不超过 150 字。
- 如果画面是加载中、纯黑、或完全没有可读信息，只输出：无有效信息`

/** Assembled once per request; keeps the two prompts from drifting apart. */
function buildDialogueSystem(
  persona: string,
  gameContext: string | undefined,
  brevity: number,
  dual: boolean,
) {
  return [
    persona.trim(),
    '',
    BEHAVIOUR_RULES,
    '',
    `长度限制：回复控制在 ${brevity} 个字以内。宁短勿长。`,
    dual
      ? '\n你看不到游戏画面本身。你读到的是一台观察器逐帧记录的画面日志，按时间顺序排列，最后一条是当前画面。把它当作你自己亲眼看到的东西来说话，不要提到"日志""记录""观察器"这些词，也不要说自己看不见。'
      : '',
    gameContext?.trim()
      ? `\n玩家提供的背景信息（视为真实，优先采信）：\n${gameContext.trim()}`
      : '',
  ]
    .join('\n')
    .trim()
}

type Body = {
  /** Vision model id for the gateway path. */
  model: string
  /** Dialogue model id for the gateway path. Dual mode only. */
  textModel?: string
  mode?: PipelineMode
  /** The persona's system prompt, verbatim from the editor. */
  persona: string
  /** Free-form notes: game name, current objective, difficulty. */
  gameContext?: string
  /** Soft cap on reply length, in characters. */
  brevity?: number
  /** Base64 JPEG payloads, oldest first. The last one is "now". */
  frames?: string[]
  /** Recent transcript for continuity, oldest first. */
  history?: { role: 'ai' | 'you'; text: string }[]
  /** Past vision readings, oldest first. Dual mode only. */
  observations?: { text: string; at: number }[]
  /** Set when the player typed a question. Absent for autonomous observations. */
  question?: string
  /** Absent means "use the built-in gateway". */
  apiConfig?: ApiConfig
  /** Overrides apiConfig for the perception leg. */
  visionApi?: ApiConfig
  /** Overrides apiConfig for the dialogue leg. */
  textApi?: ApiConfig
}

export async function POST(req: Request) {
  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return new Response('请求体不是合法 JSON', { status: 400 })
  }

  const {
    model,
    textModel,
    persona,
    gameContext,
    brevity = 120,
    frames = [],
    mode = 'single',
  } = body

  if (!persona) {
    return new Response('缺少 persona', { status: 400 })
  }

  const dual = mode === 'dual'
  const visionApi = body.visionApi ?? body.apiConfig
  const textApi = body.textApi ?? body.apiConfig

  let visionModel: LanguageModel
  let dialogueModel: LanguageModel
  try {
    visionModel = resolveModel(visionApi, model, 'CUSTOM_API_KEY', '视觉模型')
    dialogueModel = dual
      ? resolveModel(
          textApi,
          textModel || model,
          'TEXT_API_KEY',
          '文字模型',
        )
      : visionModel
  } catch (err) {
    return new Response(err instanceof Error ? err.message : '接口配置无效', {
      status: 400,
    })
  }

  // Guard against a runaway client flooding the provider with frames.
  const safeFrames = frames.slice(-5)

  // Text-only history keeps continuity without re-uploading old frames.
  const history: ModelMessage[] = (body.history ?? [])
    .slice(-8)
    .filter((m) => m.text.trim().length > 0)
    .map((m) => ({
      role: m.role === 'ai' ? ('assistant' as const) : ('user' as const),
      content: m.text,
    }))

  const question = body.question?.trim()

  // ---------------------------------------------------------------- single
  // One model both looks and talks. Simpler, but every follow-up re-uploads
  // the same images, and memory is capped at the frame window.
  if (!dual) {
    const framePrompt =
      safeFrames.length > 1
        ? `以下是最近 ${safeFrames.length} 帧游戏画面，按时间顺序排列，最后一张是当前画面。请结合这几帧的变化来理解正在发生什么。`
        : '这是当前的游戏画面。'

    const instruction = question
      ? `${framePrompt}\n\n玩家问你：${question}`
      : `${framePrompt}\n\n如果有值得立刻告诉玩家的事，用你的角色口吻说一句。如果没有，只输出 PASS。`

    const content: UserModelMessage['content'] = [
      ...safeFrames.map((data) => ({
        type: 'file' as const,
        data,
        mediaType: 'image/jpeg',
      })),
      { type: 'text' as const, text: instruction },
    ]

    try {
      const result = streamText({
        model: visionModel,
        system: buildDialogueSystem(persona, gameContext, brevity, false),
        messages: [...history, { role: 'user', content }],
        maxOutputTokens: 400,
        temperature: 0.8,
      })
      return result.toTextStreamResponse()
    } catch (err) {
      const message = err instanceof Error ? err.message : '模型调用失败'
      console.log('[v0] coach single-stage error:', message)
      return new Response(message, { status: 500 })
    }
  }

  // ------------------------------------------------------------------ dual
  // Stage one: pixels in, one short factual note out. This is the only call
  // that ever pays for image tokens, and it pays for them exactly once.
  let observation = ''
  if (safeFrames.length > 0) {
    try {
      const visionContent: UserModelMessage['content'] = [
        ...safeFrames.map((data) => ({
          type: 'file' as const,
          data,
          mediaType: 'image/jpeg',
        })),
        {
          type: 'text' as const,
          text:
            safeFrames.length > 1
              ? `这是最近 ${safeFrames.length} 帧，按时间顺序排列，最后一张是当前画面。记录当前状态，并写出帧之间的变化。`
              : '记录这一帧的状态。',
        },
      ]

      const seen = await generateText({
        model: visionModel,
        system: OBSERVER_PROMPT,
        messages: [{ role: 'user', content: visionContent }],
        // Facts, not prose: low temperature and a tight budget.
        maxOutputTokens: 300,
        temperature: 0.2,
      })
      observation = seen.text.trim()
    } catch (err) {
      const message = err instanceof Error ? err.message : '视觉模型调用失败'
      console.log('[v0] coach vision-stage error:', message)
      return new Response(`视觉模型出错：${message}`, { status: 500 })
    }
  }

  const usable = observation && observation !== '无有效信息'

  // Nothing readable on screen and no question pending: skip the second call
  // entirely rather than paying a text model to say nothing.
  if (!usable && !question) {
    return new Response('PASS', {
      headers: { 'x-observation': encodeURIComponent(observation) },
    })
  }

  // Stage two: the accumulated notes are plain text, so a long window here
  // costs a fraction of what a handful of extra images would.
  const log = (body.observations ?? []).filter((o) => o.text.trim().length > 0)
  const logText = [
    ...log.map((o, i) => `[${i + 1}] ${o.text}`),
    usable ? `[${log.length + 1}] ${observation}（当前画面）` : '',
  ]
    .filter(Boolean)
    .join('\n')

  const instruction = question
    ? `画面日志：\n${logText || '（暂无画面记录）'}\n\n玩家问你：${question}`
    : `画面日志：\n${logText}\n\n如果最新画面里有值得立刻告诉玩家的事，用你的角色口吻说一句。如果没有，只输出 PASS。`

  try {
    const result = streamText({
      model: dialogueModel,
      system: buildDialogueSystem(persona, gameContext, brevity, true),
      messages: [...history, { role: 'user', content: instruction }],
      maxOutputTokens: 400,
      temperature: 0.8,
    })

    // The reading rides along in a header so the client can log it without a
    // second round trip. Header values must be ASCII, hence the encoding.
    return result.toTextStreamResponse({
      headers: { 'x-observation': encodeURIComponent(observation) },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : '文字模型调用失败'
    console.log('[v0] coach text-stage error:', message)
    return new Response(`文字模型出错：${message}`, { status: 500 })
  }
}
