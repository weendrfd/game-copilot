import type { ApiConfig, Settings, TtsConfig } from './types'

/**
 * Quick-fill endpoints for the custom provider. All of these speak the
 * OpenAI chat-completions dialect, which is what the adapter expects.
 * The suggested model is a vision-capable one, because a text-only model
 * will silently ignore the frames.
 */
export const ENDPOINT_PRESETS = [
  {
    label: 'OpenAI 官方',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    note: '需要 sk- 开头的密钥',
  },
  {
    label: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.0-flash-001',
    note: '一个密钥聚合几十家模型，适合试不同模型',
  },
  {
    label: '硅基流动',
    baseURL: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-VL-72B-Instruct',
    note: '国内直连，无需代理',
  },
  {
    label: '阿里通义（兼容模式）',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-max-latest',
    note: '注意用 compatible-mode 路径，不是原生路径',
  },
  {
    label: '智谱 GLM',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4v-flash',
    note: 'glm-4v-flash 目前免费额度较大',
  },
  {
    label: 'Ollama（本机）',
    baseURL: 'http://localhost:11434/v1',
    model: 'qwen2.5vl:7b',
    note: '完全离线，画面不出本机。密钥留空即可',
  },
  {
    label: 'LM Studio（本机）',
    baseURL: 'http://localhost:1234/v1',
    model: 'qwen2-vl-7b-instruct',
    note: '在 LM Studio 里先启动本地服务器',
  },
] as const

export const DEFAULT_API_CONFIG: ApiConfig = {
  provider: 'gateway',
  baseURL: '',
  apiKey: '',
  customModel: '',
}

/**
 * Quick-fill endpoints for hosted text-to-speech. All of these expose an
 * OpenAI-compatible `/audio/speech` route.
 */
export const TTS_PRESETS = [
  {
    label: 'OpenAI 官方',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini-tts',
    voice: 'nova',
    note: '中文自然度好，nova / shimmer 偏女声，onyx 偏男声',
  },
  {
    label: '硅基流动',
    baseURL: 'https://api.siliconflow.cn/v1',
    model: 'FunAudioLLM/CosyVoice2-0.5B',
    voice: 'FunAudioLLM/CosyVoice2-0.5B:alex',
    note: '国内直连，声音 id 要带模型前缀',
  },
  {
    label: '智谱 GLM',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'cogtts',
    voice: 'tongtong',
    note: '国内直连，中文语调稳定',
  },
  {
    label: '本机 Kokoro / OpenedAI',
    baseURL: 'http://localhost:8880/v1',
    model: 'kokoro',
    voice: 'zf_xiaobei',
    note: '完全离线，需自行部署。密钥留空即可',
  },
] as const

/**
 * Text-only models for the dialogue leg of the dual pipeline. These never see
 * an image, so the picks are about voice quality and persona stability rather
 * than visual reasoning — and text tokens cost a fraction of image tokens.
 */
export const TEXT_MODELS = [
  {
    id: 'anthropic/claude-haiku-4.5',
    label: 'Claude Haiku 4.5',
    note: '语感最好，长对话人格不易漂移，推荐默认',
  },
  {
    id: 'openai/gpt-5.4-mini',
    label: 'GPT-5.4 Mini',
    note: '表达自然，指令遵循稳定',
  },
  {
    id: 'google/gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    note: '最快最便宜，适合高频播报',
  },
  {
    id: 'anthropic/claude-sonnet-4.5',
    label: 'Claude Sonnet 4.5',
    note: '战术推理最强，成本也最高',
  },
] as const

/**
 * Curated vision-capable models available through the Vercel AI Gateway.
 * Ordered cheapest/fastest first, because high-frequency sampling is the
 * normal case and cost scales linearly with frame count.
 */
export const VISION_MODELS = [
  {
    id: 'google/gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    note: '最便宜最快，适合 1 秒级高频抽帧',
  },
  {
    id: 'google/gemini-3.7-flash',
    label: 'Gemini 3.7 Flash',
    note: '速度与理解力的平衡点，推荐默认',
  },
  {
    id: 'google/gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro',
    note: '复杂局势推理更强，延迟更高',
  },
  {
    id: 'openai/gpt-5.4-mini',
    label: 'GPT-5.4 Mini',
    note: '文字表达自然，角色扮演稳定',
  },
  {
    id: 'anthropic/claude-haiku-4.5',
    label: 'Claude Haiku 4.5',
    note: '语感好，长对话人格不易漂移',
  },
] as const

export const DEFAULT_SETTINGS: Settings = {
  model: 'google/gemini-3.5-flash-lite',
  textModel: 'anthropic/claude-haiku-4.5',
  // Dual by default: it bills each frame once instead of re-uploading the
  // last few images on every turn, and it remembers far longer.
  pipelineMode: 'dual',
  observationMemory: 30,
  intervalSec: 4,
  changeThreshold: 12,
  // Only the newest frame goes to the vision model in dual mode, so the
  // multi-frame window matters mainly for single mode.
  frameMemory: 2,
  frameWidth: 768,
  brevity: 120,
  voiceEnabled: false,
  voiceURI: '',
  voiceRate: 1.05,
  showObservations: false,
  gameContext: '',
}

export const DEFAULT_TTS_CONFIG: TtsConfig = {
  // Browser speech is free, adds no latency, and never leaves the machine.
  provider: 'browser',
  baseURL: '',
  apiKey: '',
  model: '',
  voice: '',
  speed: 1,
}
