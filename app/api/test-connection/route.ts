import { generateText, type LanguageModel } from 'ai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import type { ApiConfig, ApiRole } from '@/lib/types'

export const maxDuration = 30

/**
 * A 64x64 solid red PNG (RGB 220,38,38), generated deterministically and
 * verified to decode to real pixel data.
 *
 * Two things matter here:
 *  - It must contain actual pixels. A structurally-valid-but-empty image makes
 *    the model answer from nothing, so the test would pass without ever proving
 *    the vision path works.
 *  - It must not be 1x1. Several providers reject images below a minimum
 *    dimension, which would fail for the wrong reason.
 */
const PROBE_IMAGE =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsEtz/QMZxgi+hcEKLNO+FgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQGBywK5G4EPzFmrLgAAAABJRU5ErkJggg=='

/**
 * Ways a model might name the probe colour. This has to be generous: models
 * answer "红色", "深红", "brick red", "#DC2626", or "rgb(220,38,38)" for the
 * exact same image, and a narrow pattern turns valid answers into scary
 * failures.
 */
const RED_WORDS =
  /红|赤|绯|朱|red|crimson|scarlet|vermilion|ruby|maroon|brick|dc2626|220\s*,\s*38/i

type Body = ApiConfig & {
  /** Which leg is being tested. Defaults to vision for older clients. */
  role?: ApiRole
  /** Gateway model id to probe when provider is 'gateway'. */
  gatewayModel?: string
}

export async function POST(req: Request) {
  let api: Body
  try {
    api = (await req.json()) as Body
  } catch {
    return Response.json({ ok: false, error: '请求体不是合法 JSON' })
  }

  const role: ApiRole = api.role === 'text' ? 'text' : 'vision'
  // The two legs read different env vars so they can use different providers.
  const envKey = role === 'text' ? 'TEXT_API_KEY' : 'CUSTOM_API_KEY'

  let model: LanguageModel
  if (api.provider === 'custom') {
    const baseURL = api.baseURL?.trim()
    const modelId = api.customModel?.trim()
    if (!baseURL) return Response.json({ ok: false, error: '请先填写 API 地址' })
    if (!modelId) return Response.json({ ok: false, error: '请先填写模型名称' })

    const apiKey = api.apiKey?.trim() || process.env[envKey] || ''
    model = createOpenAICompatible({
      name: 'custom',
      baseURL,
      ...(apiKey ? { apiKey } : {}),
    })(modelId)
  } else {
    model =
      api.gatewayModel?.trim() ||
      (role === 'text' ? 'anthropic/claude-haiku-4.5' : 'google/gemini-3.5-flash-lite')
  }

  const started = Date.now()
  try {
    const { text } = await generateText({
      model,
      // 24 was far too tight. Reasoning models burn their budget on internal
      // thinking and return empty text, and chatty models get cut off
      // mid-sentence ("这张图片的颜色是纯" — truncated before 红色). Both look
      // like a broken connection when the connection is fine.
      maxOutputTokens: 200,
      // Without this the same model phrases the answer differently every run,
      // which is exactly what makes the test pass and fail at random.
      temperature: 0,
      messages: [
        role === 'vision'
          ? {
              role: 'user',
              content: [
                { type: 'file', data: PROBE_IMAGE, mediaType: 'image/png' },
                { type: 'text', text: '这张图是什么颜色？只回答颜色名。' },
              ],
            }
          : {
              role: 'user',
              // A text model never sees a frame, so probing it with an image
              // would fail for the wrong reason.
              content: '只回复两个字：收到',
            },
      ],
    })

    const reply = text.trim()
    const ms = Date.now() - started

    // An empty reply used to slip through as success, which is the worst
    // outcome: green light, blind coach. The connection worked, but we learned
    // nothing about whether the model can see.
    if (!reply) {
      return Response.json({
        ok: false,
        error:
          '接口通了，但模型返回了空内容。多半是推理型模型把额度用在内部思考上了，换一个非推理的视觉模型更稳。',
      })
    }

    // A vision model that connects fine but can't actually read the frame is
    // the worst failure mode: everything looks green, then the coach talks
    // nonsense all session.
    //
    // But "didn't say red" is weaker evidence than it sounds — models describe
    // the same image as "深红", "#DC2626", or "纯色图片". So this is a warning,
    // not a failure: the connection is genuinely fine and forcing a red X here
    // is what made the test feel flaky.
    if (role === 'vision' && !RED_WORDS.test(reply)) {
      return Response.json({
        ok: true,
        warn: true,
        ms,
        reply: reply.slice(0, 80),
        error: `连接正常，但模型没明确说出「红色」。如果它答的是色号或近似色，那没问题；如果完全不沾边，说明这个模型读不了画面，换一个。`,
      })
    }

    return Response.json({ ok: true, ms, reply: reply.slice(0, 80) })
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err)
    console.log(`[v0] test-connection (${role}) failed:`, raw)

    // Map the failures people actually hit into something actionable.
    const named = api.provider === 'custom' ? api.customModel : String(model)
    let hint = raw
    if (/401|403|invalid.*key|unauthorized/i.test(raw)) {
      hint = '密钥被拒绝（401/403）。检查密钥是否正确、是否还有余额。'
    } else if (/404|not found|does not exist/i.test(raw)) {
      hint = `找不到模型「${named}」。检查模型名拼写，或确认 API 地址是否要以 /v1 结尾。`
    } else if (/fetch failed|ECONNREFUSED|ENOTFOUND|network/i.test(raw)) {
      hint = '连不上这个地址。本机服务请确认已启动；外网服务请确认地址和网络。'
    } else if (role === 'vision' && /image|vision|multimodal|not support/i.test(raw)) {
      hint = `模型「${named}」似乎不支持图片输入。视觉模型必须能看图，请换一个。`
    }

    return Response.json({ ok: false, error: hint, raw })
  }
}
