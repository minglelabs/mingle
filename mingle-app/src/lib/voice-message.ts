/**
 * A voice message (owner, 2026-12-24): the recording itself, started by a tap
 * on the microphone in the text box (2026-12-30; by holding a button before)
 * and played by a tap on its bubble. It is an ordinary
 * room message whose metadata names the stored recording
 * (`metadata.voiceMessage`), as a photo's does. A few seconds after it is sent
 * the server writes down what was said: that becomes the message's text, with
 * translations, in the same bubble (server/voice-message).
 *
 * The recording is a 16 kHz mono WAV: iPhones and Android phones record in
 * different compressed formats and cannot all play each other's.
 */
export type VoiceMessage = { conversationId: string; messageId: string; durationMs: number; /** Its words are being written down. */ transcribing?: true }

/** The message's source text until its words are written down (or for good, when there are none). */
export const VOICE_MESSAGE_TEXT = '🎤 Voice message'
export const VOICE_MESSAGE_SAMPLE_RATE = 16_000
export const VOICE_MESSAGE_MIN_MS = 1_000
export const VOICE_MESSAGE_MAX_MS = 60_000
export const WAV_HEADER_BYTES = 44
/** One second over the longest recording: the phone stops on its own clock. */
export const VOICE_MESSAGE_MAX_BYTES = WAV_HEADER_BYTES + ((VOICE_MESSAGE_MAX_MS + 1_000) / 1000) * VOICE_MESSAGE_SAMPLE_RATE * 2

const ID = /^[\w-]{1,128}$/

export function normalizeVoiceMessage(value: unknown): VoiceMessage | undefined {
  if (!value || typeof value !== 'object') return undefined
  const { conversationId, messageId, durationMs, transcribing } = value as Record<string, unknown>
  if (typeof conversationId !== 'string' || !ID.test(conversationId) || typeof messageId !== 'string' || !ID.test(messageId)
    || typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) return undefined
  return { conversationId, messageId, durationMs: Math.round(durationMs), ...(transcribing === true ? { transcribing } : {}) }
}

/** True for a voice message whose words were not written down: it has nothing to read, translate or copy. */
export function isWordlessVoiceMessage(utterance: { voiceMessage?: unknown; originalText?: string | null }): boolean {
  const text = utterance.originalText?.trim()
  return Boolean(utterance.voiceMessage) && (!text || text === VOICE_MESSAGE_TEXT)
}

/** The same for a stored message: its metadata marks a voice message and its text is only VOICE_MESSAGE_TEXT. */
export function isWordlessVoiceMessageMetadata(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return false
  const voice = (metadata as Record<string, unknown>).voiceMessage
  return Boolean(voice) && typeof voice === 'object' && !Array.isArray(voice) && (voice as Record<string, unknown>).transcript !== 'ready'
}

/** Whole seconds as the bubble shows them, at least 1. */
export function voiceMessageSeconds(durationMs: number): number {
  return Math.max(1, Math.round(durationMs / 1000))
}

/** WeChat's bubble: longer recordings are wider, quickly at first. */
export function voiceMessageBubbleWidthPx(durationMs: number): number {
  const seconds = Math.min(60, voiceMessageSeconds(durationMs))
  return Math.round(76 + 134 * Math.sqrt((seconds - 1) / 59))
}

export function encodeVoiceWav(samples: Int16Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(WAV_HEADER_BYTES + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const ascii = (offset: number, text: string) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)) }
  ascii(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); ascii(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, VOICE_MESSAGE_SAMPLE_RATE, true); view.setUint32(28, VOICE_MESSAGE_SAMPLE_RATE * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); ascii(36, 'data'); view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i += 1) view.setInt16(WAV_HEADER_BYTES + i * 2, samples[i], true)
  return bytes
}

/** The length of a recording made by `encodeVoiceWav`; null for any other file. */
export function readVoiceWavDurationMs(bytes: Uint8Array): number | null {
  if (bytes.byteLength <= WAV_HEADER_BYTES) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ascii = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length))
  const dataBytes = view.getUint32(40, true)
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 8) !== 'WAVEfmt ' || ascii(36, 4) !== 'data'
    || view.getUint32(16, true) !== 16 || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1
    || view.getUint32(24, true) !== VOICE_MESSAGE_SAMPLE_RATE || view.getUint16(34, true) !== 16
    || dataBytes % 2 !== 0 || dataBytes !== bytes.byteLength - WAV_HEADER_BYTES) return null
  return Math.round((dataBytes / 2 / VOICE_MESSAGE_SAMPLE_RATE) * 1000)
}

/**
 * Microphone samples at the phone's own rate, brought to 16 kHz by averaging
 * each output sample's stretch of input.
 */
export function resampleToVoiceRate(chunks: readonly Float32Array[], inputRate: number): Int16Array {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const input = new Float32Array(length)
  let offset = 0
  for (const chunk of chunks) { input.set(chunk, offset); offset += chunk.length }
  const ratio = inputRate / VOICE_MESSAGE_SAMPLE_RATE
  const output = new Int16Array(Math.floor(length / ratio))
  for (let i = 0; i < output.length; i += 1) {
    const start = Math.floor(i * ratio)
    const end = Math.max(start + 1, Math.min(length, Math.floor((i + 1) * ratio)))
    let sum = 0
    for (let j = start; j < end; j += 1) sum += input[j] ?? 0
    output[i] = Math.round(Math.max(-1, Math.min(1, sum / (end - start))) * 32767)
  }
  return output
}
