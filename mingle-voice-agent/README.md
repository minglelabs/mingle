# mingle-voice-agent

## Production service (group voice rooms)

> **Back in use 2026-11-11 (evening).** In a voice talk the room's own STT
> and speaker mode are locked; a person turns interpretation on in the call
> panel. The interpreter joins a room only while a human there has the
> `interpret` attribute `on`, leaves 30 s after the last one turns it off,
> writes each speaker down once from the call audio (Soniox `stt-rt-v6`),
> drops a line nobody else reads, and reports each line and each read-aloud
> translation to the app (`app-report.ts`). In production it runs inside the
> app's single Railway service (`railway/start-single-service.mjs`); locally
> `scripts/devbox up` starts it. `VOICE_AGENT_INTERPRETER=off` keeps it out
> of every room.

`service.ts` is the production entry (`pnpm start`). It does not serve the POC
page. Every 3 s it lists rooms on the LiveKit server. For each app voice room
(`voice-*`, or `<scope>-voice-*` with `VOICE_ROOM_SCOPE`) that has at least one human, it starts one hidden interpreter
(identity `interpreter-<room>`, attribute `role=interpreter`). The interpreter
publishes `tr:<lang>` tracks and caption data on topic `interpreter`, exactly
as the POC below. It leaves 30 s after the last human.

The mingle app issues the human tokens (identity = user id, attributes
`{lang, interpret: "on"|"off", role: "speaker"}`). The agent only needs
outbound connections, so it runs fine on Railway without UDP ingress.

### Environment

| Variable | Required | Meaning |
| --- | --- | --- |
| `LIVEKIT_URL` | yes | e.g. `wss://voice.minglelabs.app` |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | yes | same pair as the LiveKit server's `keys:` |
| `SONIOX_API_KEY` | yes | speech to text |
| `GEMINI_API_KEY` | yes | TTS, and translation fallback |
| `OPENAI_API_KEY` | no | translation first choice; Gemini is used when missing or rejected |
| `PORT` | no | health server port (Railway sets it), default 8080 |
| `VOICE_AGENT_POLL_MS` | no | room poll interval, default 3000 |
| `APP_INTERNAL_URL` + `VOICE_INTERNAL_SECRET` | no | where to send usage; both unset = log only |
| `VOICE_ROOM_SCOPE` | no | unset in production: takes `voice-*` rooms. Set (to the same value as the app's) it takes only `<scope>-voice-*`. `scripts/devbox up` sets one per devbox, because a devbox uses production's LiveKit server |

Two interpreters must never watch the same rooms on one LiveKit server: both
join as `interpreter-<room>`, and each join throws the other one out. So
anything that is not production runs with a `VOICE_ROOM_SCOPE` (the app names
its rooms `<scope>-voice-...`, `mingle-app/src/server/voice/voice-calls.ts`),
or against a LiveKit server of its own.

### Reports to the app

With `APP_INTERNAL_URL` and `VOICE_INTERNAL_SECRET` (in the single service:
this container's app and, when unset, `MINGLE_REALTIME_SECRET`), header
`x-voice-internal-secret`:

- `POST /api/internal/voice/caption` `{ room, id, speaker, lang, text, translations, durationMs }`
  after a line's translations are done. The app saves it as a room message
  from the speaker that only the people in the call with interpretation on
  (and the speaker) read, and charges its speech-to-text (`durationMs`) to
  the speaker when they have interpretation on, else to the first other reader.
- `POST /api/internal/voice/playback` `{ room, id, lang, listeners, audioMs }`
  after a translation was read on a lane. The app charges each listener.

### Usage report (logged when an interpreter leaves)

When an interpreter leaves a room it POSTs to
`${APP_INTERNAL_URL}/api/internal/voice/usage` with header
`x-voice-internal-secret: ${VOICE_INTERNAL_SECRET}`:

```json
{
  "room": "voice-<channelId>-<suffix>",
  "startedAt": "2026-10-31T12:00:00.000Z",
  "endedAt": "2026-10-31T12:12:34.000Z",
  "interpretedMs": 183000,
  "byLang": { "ja": 120000, "en": 63000 },
  "byListener": { "<userId>": 120000 },
  "stats": { "segments": 41, "interpreted": 38, "echoSuppressed": 2, "errors": 1 }
}
```

`byListener` credits every listener who had that language lane on while it
played. The app endpoint does not exist yet; it lands with billing.

### Run locally against the self-hosted server

```bash
cd mingle-voice-agent && pnpm install
LIVEKIT_URL=wss://voice.minglelabs.app LIVEKIT_API_KEY=... LIVEKIT_API_SECRET=... \
SONIOX_API_KEY=... GEMINI_API_KEY=... pnpm start
curl http://localhost:8080/health
pnpm test && pnpm typecheck
```

Take the key pair from the LiveKit server config (`keys:`). Do not paste the
secret into chat, logs or commits.

### Deploy to Railway

1. New service from this repo, **Root Directory** `mingle-voice-agent`. It uses
   `mingle-voice-agent/railway.json` and `mingle-voice-agent/Dockerfile`, so it
   never rebuilds the main app service.
2. Region: Singapore (`asia-southeast1-eqsg3a`, already in `railway.json`).
3. Set the variables above. No public domain is needed; Railway's health check
   hits `/health`, which is 200 once the LiveKit server has answered a poll.
4. Run one replica only. Two replicas would put two interpreters in each room.

---

# POC notes

Voice talk with live interpretation, as a proof of concept. Everyone in a
LiveKit room publishes their mic; a server-side **interpreter** joins the same
room as an agent participant, runs each speaker through
Soniox → translation → Gemini TTS, and publishes one interpreted audio track
per listening language (`tr:ko`, `tr:ja`, …). Each client subscribes to the
other people's original audio plus the `tr:<my language>` track and mixes them
locally:

| State | Original voice | Interpretation |
| --- | --- | --- |
| Interpretation on, fixed ducking | 25% (slider) | 100% |
| Interpretation on, dynamic ducking | 15% only while a line plays, else 100% | 100% |
| Interpretation off | 100% | unsubscribed |
| Same language as me | 100% | none |

Because the interpretation arrives as a WebRTC track, the browser's echo
canceller sees it like any other call audio. That is the main reason this runs
through an SFU instead of P2P plus a separate TTS player.

Not wired into `mingle-app` yet: no auth, no DB, no billing. The test page in
`public/` stands in for the app UI.

## Pieces

- `poc-server.ts`: test page, `/api/token` join tokens, one interpreter per
  room (started on the first token request, leaves 30 s after the last person).
  With a local LiveKit it also proxies LiveKit signaling at `/rtc`, so one https
  tunnel serves both the page and signaling.
- `interpreter.ts`: the agent. Per speaker: `AudioStream` (16 kHz) →
  `SonioxStream`. Per finalized line: translate + streaming TTS start right
  away for every language some *other* listener has interpretation on for;
  each language lane plays lines strictly in order. Captions, translations and
  per-line timings go out as data messages on topic `interpreter`.
  - Echo guard: a line that matches what a lane just played, or what another
    speaker just said, within 12 s is dropped as mic pickup instead of being
    re-interpreted.
- `soniox-stream.ts`: Soniox realtime (`stt-rt-v5`, endpoint detection on,
  language hint = speaker's language).
- `translate.ts`: GPT (`gpt-6-luna`, Fast tier, no reasoning) first. If the
  OpenAI key is rejected, it falls back to Gemini `gemini-2.5-flash-lite`
  (Priority tier). A result that isn't written in the target language is
  retried once without context.
- `tts.ts`: Gemini TTS over the Interactions API **streaming** (SSE), with the
  same voices and styles as mingle-app. Leading silence is trimmed.
- `scripts/bench.ts`: headless end to end run (see below).

## Run locally

```bash
brew install livekit
pnpm install
pnpm livekit          # terminal 1: livekit-server --dev (devkey/secret)
pnpm server           # terminal 2: http://localhost:4100
```

Keys come from `.env.local` here, the repo root `.env.local`, or the file named
by `VOICE_POC_ENV_FILE`. From a worktree, point it at the main checkout:
`VOICE_POC_ENV_FILE=~/mingle/.env.local pnpm server`. Needed:
`SONIOX_API_KEY`, `GEMINI_API_KEY`, and optionally `OPENAI_API_KEY` (without a
working one, translation runs on Gemini). The port is `VOICE_POC_PORT`
(default 4100).

### Two phones (same Wi-Fi as the Mac)

iPhone Safari only allows the mic over https:

```bash
ngrok http 4100
```

Open the https URL on two phones, pick different languages, join the same
room. Signaling goes through the tunnel; audio goes over UDP straight to the
Mac's LAN IP (allow incoming connections for `livekit-server` if macOS asks).
Keep "WebAudio로 믹스" on: iOS ignores `<audio>.volume`, so per-track volume
only works through WebAudio.

### LiveKit Cloud (LTE, different networks)

Set `LIVEKIT_URL=wss://<project>.livekit.cloud`, `LIVEKIT_API_KEY`,
`LIVEKIT_API_SECRET`. The page then connects to LiveKit Cloud directly, with
TURN included. No `pnpm livekit` and no `/rtc` proxy are needed.

## Benchmark

```bash
pnpm bench                     # private room, in-process interpreter
BENCH_ROOM=poc pnpm bench      # talk into a room the server interprets (e.g. open in a browser)
```

A speaker bot plays five Korean lines (macOS `say -v Yuna`) in real time. A
listener bot (Japanese, `BENCH_LISTENER_LANG`) records `tr:ja`. The bench
prints the time from the end of each spoken line to the first interpreted
audio the listener receives. The recording is saved to `.cache/bench-ja.wav`.

Results on 2026-10-29 (Mac in Korea, local LiveKit, providers over the
internet, Gemini translation because the local OpenAI key was rejected):

| | median | min | max |
| --- | --- | --- | --- |
| Speech end → interpretation heard | ~2.4 s | 2.1 s | 3.6 s |

Breakdown per line: Soniox endpoint ~0.65 s (two lines took ~1.9 s), translation
~0.8–1.2 s, TTS first audio ~0.7–0.9 s, lane queue 0. Non-streaming TTS
(waiting for the whole clip) put the median at ~3.6 s; streaming cut it to
~2.1–2.5 s.

## Still open (what the POC is for)

- Speakerphone echo on real phones: whether AEC removes the interpreted track,
  and how often the echo guard fires. Check the page's "에코 차단" count.
- iOS Safari per-track volume with WebAudio mixing (fixed and dynamic ducking).
- GPT vs Gemini translation latency and quality (needs a valid `OPENAI_API_KEY`).
- Endpoint tuning: some lines wait ~1.9 s for Soniox's `<end>`
  (`VOICE_SONIOX_MAX_ENDPOINT_DELAY_MS`, default 1500).
- Native app: the RN app would use `@livekit/react-native`, not a WebView, for
  background audio, routing and CallKit.
