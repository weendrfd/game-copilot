/** A user-editable AI role. Everything about how the AI behaves lives here. */
export type Persona = {
  id: string
  name: string
  /** One-line description shown in the library list. */
  tagline: string
  /** The full system prompt. This is what actually drives the model. */
  prompt: string
  /** Built-in presets cannot be deleted, only duplicated. */
  builtIn?: boolean
}

/** Where a message came from. */
export type MessageRole = 'ai' | 'you' | 'system'

export type CoachMessage = {
  id: string
  role: MessageRole
  text: string
  /** ms since epoch */
  at: number
  /** True while tokens are still streaming in. */
  streaming?: boolean
  /** Thumbnail of the frame this message was based on, if any. */
  thumb?: string
  /** The vision model's raw reading behind this line. Dual mode only. */
  observation?: string
}

export type CaptureStatus = 'idle' | 'requesting' | 'live' | 'error'

export type Settings = {
  /** Vision model id when using the built-in gateway. */
  model: string
  /** Dialogue model id when using the built-in gateway in dual mode. */
  textModel: string
  /** Whether one model does everything, or perception and dialogue are split. */
  pipelineMode: PipelineMode
  /** How many past observations the dialogue model reads. Text is cheap. */
  observationMemory: number
  /** Seconds between frame samples. */
  intervalSec: number
  /** 0-100. How much the picture must change before a frame is sent. */
  changeThreshold: number
  /** How many recent frames to send as short-term visual memory. */
  frameMemory: number
  /** Longest width of the JPEG sent to the model. */
  frameWidth: number
  /** Ask the model to keep replies under this many characters. */
  brevity: number
  /** Speak replies out loud. Engine depends on TtsConfig.provider. */
  voiceEnabled: boolean
  /** SpeechSynthesisVoice.voiceURI, used by the browser engine only. */
  voiceURI: string
  voiceRate: number
  /** Show the vision model's raw readings in the feed. Useful for tuning. */
  showObservations: boolean
  /** Free-form extra context: game name, your goal, difficulty, etc. */
  gameContext: string
}

/** Where model calls are sent. */
export type ApiProvider = 'gateway' | 'custom'

/**
 * Kept separate from Settings so the key can be cleared independently and is
 * never bundled into a persona export.
 */
export type ApiConfig = {
  provider: ApiProvider
  /** OpenAI-compatible endpoint root, e.g. https://api.openai.com/v1 */
  baseURL: string
  /** Left empty means "read it from the server's env file instead". */
  apiKey: string
  /** Exact model id as your provider spells it. */
  customModel: string
}

/**
 * How work is split between models.
 *
 * `single` sends frames straight to one model that both looks and talks.
 * `dual` splits it: a vision model turns pixels into a short factual note,
 * then a text model reads the accumulated notes and speaks in character.
 * Dual is cheaper per frame (each image is billed once instead of being
 * re-uploaded with every follow-up) and remembers far more, because the notes
 * are plain text and hundreds of them fit where five images would not.
 */
export type PipelineMode = 'single' | 'dual'

/** Which leg of the pipeline a connection test targets. */
export type ApiRole = 'vision' | 'text'

/** One vision-model reading of the screen, kept as plain text. */
export type Observation = {
  id: string
  /** The model's factual description of what was on screen. */
  text: string
  /** ms since epoch */
  at: number
  /** The frame this reading came from. */
  thumb?: string
}

/** Where spoken output comes from. */
export type TtsProvider = 'browser' | 'custom'

/**
 * Hosted text-to-speech. Separate from ApiConfig because TTS endpoints take a
 * voice name rather than a vision-capable model, and most people will want a
 * different provider here than the one doing inference.
 */
export type TtsConfig = {
  provider: TtsProvider
  /** OpenAI-compatible root exposing /audio/speech. */
  baseURL: string
  apiKey: string
  /** e.g. tts-1, or a provider-specific id. */
  model: string
  /** e.g. alloy, nova, or a provider-specific voice id. */
  voice: string
  /** 0.25–4.0. Passed through to the provider. */
  speed: number
}

/** Visual state of the floating readout panel. */
export type PanelStyle = {
  opacity: number
  fontSize: number
  width: number
  height: number
}
