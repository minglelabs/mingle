// The voice talk: a LiveKit room shared by the people standing together.
// The world server decides who is in which room and hands out the join
// tokens (minted by the HashChat backend); this file only joins, publishes
// the microphone, plays the others and passes on the interpreter's captions.
//
// livekit-client is loaded on first use, so somebody who only looks around
// never downloads it.

import type { LocalAudioTrack, Participant, RemoteParticipant, RemoteTrack, RemoteTrackPublication, Room } from 'livekit-client';
import type { VoiceGrant } from '../../shared/protocol.ts';

/** What the interpreter agent (mingle-voice-agent) publishes on the "interpreter" data topic. */
export type Caption =
  | { type: 'partial'; id: string; speaker: string; lang?: string; text: string }
  | { type: 'final'; id: string; partialId?: string; speaker: string; lang?: string; text: string }
  | { type: 'translation'; id: string; lang: string; text: string };

export type VoiceHandlers = {
  onState: (state: 'connecting' | 'on' | 'off' | 'failed', room: string) => void;
  /** LiveKit identities of whoever is speaking right now (the visitor included). */
  onSpeakers: (identities: string[]) => void;
  onCaption: (caption: Caption) => void;
  onMicDenied: () => void;
  /** The browser will not play sound until the page is touched. */
  onPlaybackBlocked: (blocked: boolean) => void;
};

const INTERPRETER_PREFIX = 'interpreter-';
const TTS_LANE_PREFIX = 'tr:';

export class Voice {
  private room: Room | null = null;
  private grant: VoiceGrant | null = null;
  private queue: Promise<void> = Promise.resolve();
  private micWanted = false;
  /**
   * The microphone, opened once and kept from talk to talk (silent between them). Asking the browser for it
   * anew at every talk made iPhone Chrome put up its "microphone allowed" notice each time (the owner).
   */
  private micTrack: LocalAudioTrack | null = null;
  private soundOn = true;
  private readonly handlers: VoiceHandlers;
  private readonly decoder = new TextDecoder();

  constructor(handlers: VoiceHandlers) {
    this.handlers = handlers;
    // A phone plays a talk's voices only after a touch: any touch on the page (the stick, a
    // button, the 3D view) starts them, not just the small "Sound" chip, which is easy to miss.
    if (typeof document !== 'undefined') {
      const wake = () => {
        const room = this.room;
        if (room && !room.canPlaybackAudio) void room.startAudio().catch(() => undefined);
      };
      for (const type of ['pointerup', 'touchend', 'keydown'] as const) document.addEventListener(type, wake, { capture: true, passive: true });
    }
  }

  /** Joins the talk this grant is for (leaving any other first). */
  join(grant: VoiceGrant): void {
    this.queue = this.queue.then(() => this.doJoin(grant)).catch(() => undefined);
  }

  leave(): void {
    this.queue = this.queue.then(() => this.doLeave()).catch(() => undefined);
  }

  setMic(on: boolean): void {
    this.micWanted = on;
    const room = this.room;
    if (room) void this.applyMic(room);
    // Turned off outside a talk: let go of the microphone itself (the browser's "in use" sign goes out).
    else if (!on) this.closeMic();
  }

  /** Opens the microphone (the browser asks here, once). Throws when it may not be used. */
  async openMic(): Promise<LocalAudioTrack> {
    if (this.micTrack && this.micTrack.mediaStreamTrack.readyState === 'live') return this.micTrack;
    const { createLocalAudioTrack } = await import('livekit-client');
    const track = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    if (!this.room) await track.mute();
    this.micTrack = track;
    return track;
  }

  /** Lets go of the microphone (leaving the square, or turning it off). */
  closeMic(): void {
    this.micTrack?.stop();
    this.micTrack = null;
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    // A phone ignores an audio element's volume (iOS keeps it at 1): muting the elements is what silences them.
    for (const element of document.querySelectorAll<HTMLAudioElement>('audio[data-seoul-voice]')) element.muted = !on;
    const room = this.room;
    if (!room) return;
    for (const participant of room.remoteParticipants.values()) participant.setVolume(on ? 1 : 0);
  }

  /** Call from a tap: lets a browser that blocked playback start it. */
  unblock(): void {
    void this.room?.startAudio().catch(() => undefined);
  }

  /** Quieter with distance, so a talk sounds like standing in a group. */
  setVolume(identity: string, volume: number): void {
    if (!this.soundOn) return;
    this.room?.remoteParticipants.get(identity)?.setVolume(Math.max(0, Math.min(1, volume)));
  }

  get roomName(): string {
    return this.grant?.room ?? '';
  }

  /** The visitor's own LiveKit identity in the current talk ('' outside one). */
  get identity(): string {
    return this.room?.localParticipant.identity ?? '';
  }

  /** Fetches the code for voice talks ahead of the first one (while a newcomer is still on the way down), so that one starts sooner. */
  preload(): void {
    void import('livekit-client').catch(() => undefined);
  }

  private async doJoin(grant: VoiceGrant): Promise<void> {
    if (this.room && this.grant && this.grant.room === grant.room && this.grant.token === grant.token) return;
    await this.doLeave();
    this.grant = grant;
    this.handlers.onState('connecting', grant.room);
    try {
      const { Room: RoomClass, RoomEvent, Track } = await import('livekit-client');
      const room = new RoomClass({ adaptiveStream: false, dynacast: false, stopLocalTrackOnUnpublish: false, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.room = room;

      const wanted = (publication: RemoteTrackPublication, participant: RemoteParticipant) =>
        publication.kind === Track.Kind.Audio && !participant.identity.startsWith(INTERPRETER_PREFIX) && !publication.trackName.startsWith(TTS_LANE_PREFIX);
      room.on(RoomEvent.TrackPublished, (publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (wanted(publication, participant)) publication.setSubscribed(true);
      });
      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (track.kind !== Track.Kind.Audio) return;
        const element = track.attach();
        element.setAttribute('playsinline', '');
        element.dataset.seoulVoice = participant.identity;
        element.style.display = 'none';
        element.muted = !this.soundOn;
        document.body.append(element);
        participant.setVolume(this.soundOn ? 1 : 0);
      });
      room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        for (const element of track.detach()) element.remove();
      });
      room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        this.handlers.onSpeakers(speakers.map((speaker) => speaker.identity));
      });
      room.on(RoomEvent.DataReceived, (payload: Uint8Array, _participant?: RemoteParticipant, _kind?: unknown, topic?: string) => {
        if (topic !== 'interpreter') return;
        try {
          const message = JSON.parse(this.decoder.decode(payload)) as Caption;
          if (message && (message.type === 'partial' || message.type === 'final' || message.type === 'translation')) this.handlers.onCaption(message);
        } catch {
          // not a caption
        }
      });
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        this.handlers.onPlaybackBlocked(!room.canPlaybackAudio);
      });
      room.on(RoomEvent.Disconnected, () => {
        if (this.room !== room) return;
        this.room = null;
        this.grant = null;
        void this.micTrack?.mute().catch(() => undefined);
        this.handlers.onSpeakers([]);
        this.handlers.onState('off', grant.room);
      });

      await room.connect(grant.url, grant.token, { autoSubscribe: false });
      if (this.room !== room) return;
      for (const participant of room.remoteParticipants.values()) {
        for (const publication of participant.trackPublications.values()) {
          if (wanted(publication, participant)) publication.setSubscribed(true);
        }
      }
      this.handlers.onState('on', grant.room);
      this.handlers.onPlaybackBlocked(!room.canPlaybackAudio);
      await this.applyMic(room);
    } catch (error) {
      console.warn('[seoul] voice join failed', error);
      const room = this.room;
      this.room = null;
      this.grant = null;
      await room?.disconnect().catch(() => undefined);
      this.handlers.onState('failed', grant.room);
    }
  }

  private async applyMic(room: Room): Promise<void> {
    try {
      if (!this.micWanted) {
        await this.micTrack?.mute();
        return;
      }
      const track = await this.openMic();
      if (this.room !== room) return;
      const published = [...room.localParticipant.trackPublications.values()].some((publication) => publication.track === track);
      if (!published) await room.localParticipant.publishTrack(track);
      await track.unmute();
    } catch (error) {
      const name = (error as { name?: string } | null)?.name ?? '';
      if (name === 'NotAllowedError' || name === 'NotFoundError' || name === 'SecurityError') this.handlers.onMicDenied();
      else console.warn('[seoul] microphone failed', error);
    }
  }

  private async doLeave(): Promise<void> {
    const room = this.room;
    const grant = this.grant;
    this.room = null;
    this.grant = null;
    if (!room) return;
    for (const element of document.querySelectorAll('audio[data-seoul-voice]')) element.remove();
    // The microphone stays open, silent, for the next talk.
    await this.micTrack?.mute().catch(() => undefined);
    await room.disconnect(false).catch(() => undefined);
    this.handlers.onSpeakers([]);
    this.handlers.onState('off', grant?.room ?? '');
  }
}
