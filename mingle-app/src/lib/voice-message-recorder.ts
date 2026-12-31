/**
 * Records a voice message in the page itself (the app's web view has the
 * microphone). Raw samples are kept and turned into the one format every
 * phone plays (see voice-message.ts).
 */
import { reportUiDiagnostic } from './ui-diagnostics'
import { encodeVoiceWav, resampleToVoiceRate, VOICE_MESSAGE_MAX_MS, VOICE_MESSAGE_SAMPLE_RATE } from './voice-message'

export type VoiceRecording = { wav: Uint8Array<ArrayBuffer>; durationMs: number }

export type VoiceRecorder = {
  /** Keeps what was said so far and hears nothing until `resume`. */
  pause: () => void
  /** Goes on where it stopped. Rejects when the microphone is no longer to be had. */
  resume: () => Promise<void>
  /** How much is recorded, pauses left out. */
  elapsedMs: () => number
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

/**
 * Starts recording; call it inside the tap. `onLevel` gets the loudness
 * (0 to 1) about 20 times a second. `signal` aborts a start nobody waits for
 * any more. It hears nothing past VOICE_MESSAGE_MAX_MS.
 */
export async function startVoiceRecorder(options: { onLevel: (level: number) => void; signal: AbortSignal }): Promise<VoiceRecorder> {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: AudioContextClass }).webkitAudioContext
  // Made before the first await, while the tap still allows audio to run.
  const context = new Context()
  // How long the phone takes to hand over the microphone (owner, 2026-12-31: "마이크를 켜는 중 … 꽤 오래 걸리는데").
  const askedAt = Date.now()
  let stream: MediaStream
  try {
    void context.resume().catch(() => {})
    stream = await microphone()
  } catch (error) {
    reportUiDiagnostic('voice_mic_start', { failed: error instanceof Error ? error.name : 'unknown', micMs: Date.now() - askedAt })
    void context.close().catch(() => {})
    throw error
  }
  const stop = () => { release(stream); void context.close().catch(() => {}) }
  if (options.signal.aborted) { stop(); throw new DOMException('aborted', 'AbortError') }
  const micMs = Date.now() - askedAt
  if (context.state !== 'running') await context.resume().catch(() => {})
  reportUiDiagnostic('voice_mic_start', {
    micMs, totalMs: Date.now() - askedAt, state: context.state, gaveUp: options.signal.aborted,
    // Only whether it is a wireless earphone: the name of a device can name its owner.
    wireless: /airpods|bluetooth|buds|hands.?free/i.test(stream.getAudioTracks?.()[0]?.label ?? ''),
  })
  if (options.signal.aborted) { stop(); throw new DOMException('aborted', 'AbortError') }

  const chunks: Float32Array[] = []
  const inputRate = context.sampleRate
  const maxSamples = (VOICE_MESSAGE_MAX_MS / 1000) * inputRate
  let recorded = 0
  let paused = false
  let done = false
  let source = context.createMediaStreamSource(stream)
  const processor = context.createScriptProcessor(2048, 1, 1)
  processor.onaudioprocess = (event) => {
    if (paused || recorded >= maxSamples) return
    const samples = event.inputBuffer.getChannelData(0).subarray(0, Math.ceil(maxSamples - recorded))
    chunks.push(new Float32Array(samples))
    recorded += samples.length
    let sum = 0
    for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i]
    options.onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 6))
  }
  source.connect(processor)
  // A processor only runs while connected; it writes no output, so nothing is heard.
  processor.connect(context.destination)
  const listen = (on: boolean) => stream.getTracks().forEach((track) => { track.enabled = on })
  const end = () => { done = true; processor.onaudioprocess = null; source.disconnect(); processor.disconnect(); stop() }
  return {
    pause: () => { if (!done) { paused = true; listen(false) } },
    resume: async () => {
      if (done || !paused) return
      // The phone may have taken the microphone away meanwhile (a call, another app).
      if (stream.getTracks().some((track) => track.readyState === 'ended')) {
        const next = await microphone()
        if (done) { release(next); return }
        source.disconnect()
        release(stream)
        stream = next
        source = context.createMediaStreamSource(stream)
        source.connect(processor)
      }
      if (context.state !== 'running') await context.resume()
      if (done) return
      listen(true)
      paused = false
    },
    elapsedMs: () => (recorded / inputRate) * 1000,
    finish: () => {
      if (done) return null
      end()
      const samples = resampleToVoiceRate(chunks, inputRate)
      return samples.length ? { wav: encodeVoiceWav(samples), durationMs: Math.round((samples.length / VOICE_MESSAGE_SAMPLE_RATE) * 1000) } : null
    },
    cancel: () => { if (!done) end() },
  }
}
