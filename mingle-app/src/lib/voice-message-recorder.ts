/**
 * Records a voice message in the page itself (the app's web view has the
 * microphone). Raw samples are kept and turned into the one format every
 * phone plays (see voice-message.ts).
 */
import { encodeVoiceWav, resampleToVoiceRate, VOICE_MESSAGE_SAMPLE_RATE } from './voice-message'

export type VoiceRecording = { wav: Uint8Array<ArrayBuffer>; durationMs: number }

export type VoiceRecorder = {
  /** Ends the recording and lets go of the microphone; null when nothing was heard yet. */
  finish: () => VoiceRecording | null
  cancel: () => void
}

type AudioContextClass = typeof AudioContext

function microphone(): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') return Promise.reject(new Error('microphone_unavailable'))
  return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
}

const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop())

/** Asks for the microphone ahead of the first hold: the system's question would end it. */
export async function askVoiceMicrophone(): Promise<boolean> {
  try { release(await microphone()); return true } catch { return false }
}

/**
 * Starts recording; call it inside the touch. `onLevel` gets the loudness
 * (0 to 1) about 20 times a second. `signal` aborts a start the finger did not
 * wait for.
 */
export async function startVoiceRecorder(options: { onLevel: (level: number) => void; signal: AbortSignal }): Promise<VoiceRecorder> {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: AudioContextClass }).webkitAudioContext
  // Made before the first await, while the touch still allows audio to run.
  const context = new Context()
  let stream: MediaStream
  try {
    void context.resume().catch(() => {})
    stream = await microphone()
  } catch (error) {
    void context.close().catch(() => {})
    throw error
  }
  const stop = () => { release(stream); void context.close().catch(() => {}) }
  if (options.signal.aborted) { stop(); throw new DOMException('aborted', 'AbortError') }
  if (context.state !== 'running') await context.resume().catch(() => {})
  if (options.signal.aborted) { stop(); throw new DOMException('aborted', 'AbortError') }

  const chunks: Float32Array[] = []
  const inputRate = context.sampleRate
  const source = context.createMediaStreamSource(stream)
  const processor = context.createScriptProcessor(2048, 1, 1)
  processor.onaudioprocess = (event) => {
    const samples = event.inputBuffer.getChannelData(0)
    chunks.push(new Float32Array(samples))
    let sum = 0
    for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i]
    options.onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 6))
  }
  source.connect(processor)
  // A processor only runs while connected; it writes no output, so nothing is heard.
  processor.connect(context.destination)
  let done = false
  const end = () => { done = true; processor.onaudioprocess = null; source.disconnect(); processor.disconnect(); stop() }
  return {
    finish: () => {
      if (done) return null
      end()
      const samples = resampleToVoiceRate(chunks, inputRate)
      return samples.length ? { wav: encodeVoiceWav(samples), durationMs: Math.round((samples.length / VOICE_MESSAGE_SAMPLE_RATE) * 1000) } : null
    },
    cancel: () => { if (!done) end() },
  }
}
