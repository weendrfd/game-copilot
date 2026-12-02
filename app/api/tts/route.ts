import type { TtsConfig } from '@/lib/types'

export const maxDuration = 30

type Body = {
  text: string
  config: TtsConfig
}

/**
 * Proxies hosted text-to-speech.
 *
 * This goes through the server rather than calling the provider from the
 * browser for two reasons: the key can live in the server's env file instead
 * of localStorage, and most TTS endpoints do not send CORS headers, so a
 * direct fetch from the page would be blocked.
 */
export async function POST(req: Request) {
  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return new Response('请求体不是合法 JSON', { status: 400 })
  }

  const text = body.text?.trim()
  if (!text) return new Response('没有要朗读的文字', { status: 400 })

  const cfg = body.config
  if (cfg?.provider !== 'custom') {
    return new Response('当前不是自定义语音模式', { status: 400 })
  }

  const baseURL = cfg.baseURL?.trim().replace(/\/+$/, '')
  if (!baseURL) return new Response('语音接口缺少 API 地址', { status: 400 })
  if (!cfg.model?.trim()) {
    return new Response('语音接口缺少模型名称', { status: 400 })
  }

  const apiKey = cfg.apiKey?.trim() || process.env.TTS_API_KEY || ''

  try {
    const upstream = await fetch(`${baseURL}/audio/speech`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.model.trim(),
        input: text,
        voice: cfg.voice?.trim() || 'alloy',
        // Providers clamp this themselves; keep it in the documented range.
        speed: Math.min(4, Math.max(0.25, cfg.speed || 1)),
        response_format: 'mp3',
      }),
    })

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '')
      return new Response(explainTtsError(upstream.status, detail), {
        status: 502,
      })
    }

    const audio = await upstream.arrayBuffer()
    return new Response(audio, {
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'audio/mpeg',
        'cache-control': 'no-store',
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : '语音请求失败'
    console.log('[v0] tts error:', message)
    return new Response(`无法连接语音接口：${message}`, { status: 502 })
  }
}

/** Turns provider status codes into something actionable. */
function explainTtsError(status: number, detail: string) {
  const tail = detail.slice(0, 200)
  if (status === 401 || status === 403) {
    return `语音接口拒绝了密钥（${status}）。检查密钥是否正确、是否开通了语音合成权限。${tail}`
  }
  if (status === 404) {
    return `找不到语音接口（404）。确认地址是否要以 /v1 结尾，以及模型名是否拼写正确。${tail}`
  }
  if (status === 429) {
    return `语音接口限流（429）。稍后再试，或降低播报频率。${tail}`
  }
  if (status === 400) {
    return `语音接口拒绝了请求（400）。最常见的原因是声音 id 不对——有些服务商要求声音名带模型前缀。${tail}`
  }
  return `语音接口返回 ${status}。${tail}`
}
