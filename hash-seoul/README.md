# Hash Seoul

A walkable 3D Seoul in the browser: Gwanghwamun Square and Gyeongbokgung Palace as one wide map. Walk up to
somebody and a voice talk starts by itself; people nearby also see your chat. Speech and chat are translated live
by HashChat's backend. It is a service of its own, like Hash Rush: it runs inside HashChat (embedded) and on the
open web, where it leads visitors to the HashChat app.

"Hash Seoul" is a working name. It is one constant (`SERVICE_NAME` in `src/config.ts`) plus the titles in
`index.html`.

## Try it

```bash
pnpm install
pnpm dev          # http://localhost:4310 (a phone on the same Wi-Fi: http://<this computer>:4310)
```

`pnpm dev` runs the page and the world server with six wandering demo visitors. You can walk, meet them and chat.
Voice and translation need HashChat's backend:

```bash
pnpm dev:stack    # + local LiveKit, HashChat (mingle-app) on the local database, the interpreter
```

`dev:stack` needs `livekit-server` (Homebrew), `mingle-app` and `mingle-voice-agent` installed, the worktree's
local database (`mingle-app/.env`, set up by devbox) and the provider keys in the main checkout's `.env.local`.
It refuses to start HashChat against a database that is not on this computer. Ports: page 4310, world 4311,
HashChat 4320, interpreter 4321, LiveKit 7980–7982 (`WEB_PORT`, `SEOUL_PORT`, `APP_PORT`, `AGENT_PORT`,
`LIVEKIT_PORT` move them). A phone's browser gives a microphone only to an `https` page, so voice on a phone
needs a tunnel; on this computer `localhost` is enough.

Two browser windows (one of them private, so it is another visitor) are enough to try a talk.

## How it works

```
browser (src/)  ──ws──▶  world server (server/)  ──http──▶  HashChat (mingle-app)
   │   three.js world, HUD        positions, who is near whom,      tickets, LiveKit tokens,
   │                              chat, the free-AI clock            translation
   └──── LiveKit (voice) ◀──────────────────────────────────────── interpreter (mingle-voice-agent)
```

- **Map** (`shared/map.ts`): 480 m × 1290 m, used by both sides. The server moves everybody (10 Hz) and stops them
  at walls, water and terraces; the page draws the same shapes. South of the gate it is Gwanghwamun as it stands
  (OpenStreetMap, © OpenStreetMap contributors, at 1 m = 1 unit): Sajik-ro's two carriageways round the gate's
  platform, Sejong-daero's seven lanes on the east, the square's forest axis (west) and monument axis (east) with
  its fountains, columns, ramp, pillars and stream, Sejongno Park, and the buildings around it by footprint and
  height (`src/world/city.ts`, `src/world/square.ts`). The palace behind the gate is drawn at about half scale.
- **Sky** (`shared/seoul.ts`, `src/world/sky.ts`, `server/weather.ts`): the sun stands where it stands over
  Gwanghwamun now (day, dusk, the blue hour, night with stars, lit windows and lamps); the world server reads
  Seoul's weather from MET Norway every ten minutes and hands it to every page (cloud, fog, rain, sleet, snow;
  never a sound). On a developer's machine `?time=21:30`, `?weather=rain|snow|...` and `?season=xmas|none`
  preview them.
- **Christmas** (11-25 to 01-06, Seoul's calendar; `src/world/xmas.ts`): a golden tree of lights in front of
  King Sejong (the `tree` spot, where newcomers arrive), the market's red-roofed stalls on four rays south of it
  (`MARKET_STALLS`; they block walking only in the season, `openMarket`), strings of bulbs, lit square trees, a
  blue tree by the Sejong Center, wreaths on the lamps, a "Merry Christmas" arch and three swaying inflatable
  Santas (one on Kyobo's roof). Everybody is in clothes of their own: the AI passers-by each in theirs the whole year, and one newcomer in six
  starts in Santa's suit and cap (`look.suit`, `hat: 5`); the look picker has a 🎅 suit button.
- **Fireworks** (`src/world/fireworks.ts`, `src/sound/fireworks.ts`): over the palace from 19:00 to 01:00 on
  nights without rain, sleet or fog. About one burst in three is heard as a distant boom (made with Web Audio,
  late by the distance at the speed of sound), only while the page's sound is on and after a tap.
- **Royal guard** (`shared/seoul.ts` `guardDuty`, `src/world/guards.ts`): four guards keep watch at the gate
  09:30 to 16:30; at 10:00 and 14:00 (20 minutes) the guard changes on the forecourt (captains, a drummer, four
  flags, spearmen). Not on Tuesdays. The map sheet says when, and leads there while it is on. `?time=10:05`
  previews it.
- **Giving berries** (`shared/giving.ts`, `server/hearts.ts`, `src/world/giving.ts`): five red berries on the
  square. Next to one a chip opens its sheet: everybody's hearts so far and "add my heart" (once a Seoul day per
  visitor, a ceiling per network address; kept in `SEOUL_DATA_DIR/hearts.json`, shared by every copy of the map).
  "Donate" is there but off until payments are wired (`GIVING.paymentsOpen`). The berry's name is ours
  ("나눔 열매"); a charity's name goes in `GIVING.name` only with its permission.
- **Graphics quality** (`src/world/quality.ts`): three tiers (high, medium, low) set the pixel density, the share
  of rain, snow, clouds and firework sparks, and whether petals and the lanterns' glow are drawn (the cars always
  are: they can knock you over).
  - Auto (the default) first guesses from what the browser tells: the GPU's name, memory, cores, data saver and a
    2G connection. Then it watches the frame rate and steps down a tier when it stays under 40 for 3 s. A steady 30
    counts as a capped screen (low-power mode), not a slow one. The tier it settles on is kept for the next visit
    (14 days).
  - When the GPU takes WebGL away, the next visit starts on low. If WebGL comes back, auto drops to low. If it
    does not come back within 4 s, the page loads again, once a minute at most.
  - Settings → 화질 picks 자동 / 높음 / 보통 / 낮음 (kept in the browser).
  - On a developer's machine, `?quality=low` forces a tier.
- **Walking round things** (`shared/map.ts` `findPath`): a tap on the ground, a person or a chip walks the
  straight line when it is clear. Otherwise it walks round stalls, trees, walls and terrace edges, corner by corner,
  found on a 0.8 m grid (a few ms). It crosses Sejong-daero at a crosswalk rather than between the cars, unless the
  walk starts or ends on the road, or the way round is far longer.
- Where two walkable areas meet edge to edge (the square and the avenue, the avenue and the far sidewalk), the seam
  is ground too (`isFreeIgnoringTrees`).
- **Camera** (`src/world/engine.ts` `placeCamera`): a drag turns and raises the camera round the visitor. Dragged
  up past its lowest place (a bit over eye height), the camera stays there and the view tilts up, up to about 50°:
  the sky, the statues' heads, the tops of buildings. Walking off brings the view back down within a second or so.
- **Clock tower** (`src/world/clocktower.ts`, `CLOCK_TOWER` in `shared/map.ts`): the real square has none. This one
  stands at the square's east edge by the avenue (16, 385), beside where people arrive and clear of the crosswalk.
  It is 11.5 m tall, with a clock face on each side of its bronze head and an amber panel at eye level ("SEOUL 21:30").
  The hands follow Seoul's time (the world's clock, so `?time=` moves them too), and the faces glow at night.
- **Lights of Gratitude 23** (`src/world/gratitude.ts`, `src/world/flags.ts`, `GRATITUDE_*` in `shared/map.ts`): the
  Garden of Gratitude's 23 granite stones on the square's west side, each a bench sweeping up into a 6.25 m blade.
  They run south to north in the order the countries came: the 16 that sent combat troops (United States, United
  Kingdom, Canada, Australia, New Zealand, France, the Netherlands, Belgium, Luxembourg, Greece, Türkiye, the
  Philippines, Thailand, Colombia, South Africa, Ethiopia), the 6 that sent medical units (Norway, Sweden, Denmark,
  Italy, India, Germany), then Korea. Each flies its flag toward the square (1.2 × 0.8 m, hung off the blade over
  head height, stirring a little: `GRATITUDE_FLAG`), so the 23 can be told from across the square, and carries it
  small on both faces of the blade (drawn on a canvas, all at 3:2). The gaps between the stones can be walked into. From 19:00 to 07:00 Seoul time
  a beam rises from every tip and the 23 meet in one point 58 m up. In front (east) a low stone reads
  "Thank You for Your Service" and, beside it, "대한민국을 위해 헌신해 주셔서 감사합니다".
- **Talking**: while somebody's voice is heard, their avatar nods along, gestures with a paw and sways a little
  (`Avatar.setTalking`), on top of the ripple on their name tag.
- **Talk** (`server/proximity.ts`): within 6 m two people join one talk, up to 8; it ends for someone 9.5 m away.
  Each talk is a LiveKit room `voice-seoul-<instance>-<group>`. The world server asks HashChat for each person's
  join token; the page never chooses a room.
  - Party (the "파티" button on the talk chip; `pin` / `unpin` in the protocol): the talk's people, up to 8
    (`MAX_PARTY`), stay one talk however far apart they walk, each heard at full volume. Strangers still join by
    walking up. Anybody can leave; one person left ends it, and leaving the world or turning auto voice off leaves
    too. Party members show in violet: their name tags, speech bubbles and chat lines.
  - Who is speaking (`src/speakers.ts`): a list on the right side, as in a game's voice chat. Each line has a mic
    that ripples and the name: the visitor in amber, the party in violet. Somebody who stops fades for a moment.
    It hides while the chat log is open or the keyboard is up.
  - Auto voice (settings, on by default, remembered on the device): off keeps the visitor out of every talk, so
    nobody hears them and they hear nobody; typed chat still works. The others see 🔇 by their name, and the
    visitor gets a chip that turns it back on.
- **Interpretation**: on in every talk of two or more while the free AI lasts (the same language too: see
  "Two languages" below). The interpreter joins a `voice-seoul-*` room while somebody in it has `interpret: on`,
  and sends captions and translations on the `interpreter` data topic. The page shows them as captions (no spoken
  translation). Each person's token carries a `listenLang` (English for Korean, Korean for the rest), so the
  interpreter writes their own words in a second language too.
- **Two languages** (`companionLanguage` in `shared/protocol.ts`, `lineLanguages` in `src/store.ts`): every line
  shows twice. In the reader's language, big; under it, small, the other one: the words as said when they were
  in another language, else English for Korean and Korean for any other language. Your own lines get their
  second language too. A chat message is translated once for every reader plus Korean and English; each reader
  pays 3 s of the free AI, the sender nothing for their own. Speech bubbles over heads show the same two rows.
- **Sound**: browsers hold voices back until the page is touched; any touch, tap or key starts them. The speaker
  button mutes everyone you hear (on phones by muting the audio elements, since iOS ignores their volume). The
  mic button ripples while you are heard. The world server logs when each person's voice joined, in seconds after
  their token, or that it failed.
- **Chat log**: small by default (the speech bubbles over heads carry the talk). Shut, it shows the last three
  lines, the older ones faint. A tap on it, or on the message box, opens it; a tap anywhere else shuts it and puts
  the keyboard away. While typing, only the controls rise with the keyboard; the 3D view stays where it is.
- **After a jump**: arriving somewhere (entering, the map, a spot), the camera turns to a side where nothing
  stands between it and the visitor.
- **Gathering spots** (`shared/map.ts` `SPOTS`, `src/world/spots.ts`): fifteen places on the square to sit down
  together, each where the real square has somewhere to sit: wooden decks under its pines, zelkovas and cherries,
  straw cushions around a brazier, mats on the Yukjo lawn and in Sejongno Park, decks under silk lanterns, the
  Gwanghwamun steps and Sejong Center's steps, spring tables with wide benches, and the ring of stools round the
  big tree. Any two are at least 29.6 m apart, so their chats never overlap. Each has a 7 m ring on the ground,
  a banner on a pole and a label that counts who is there.
  - Everybody inside a ring is one talk and one chat, however far apart they sit, up to 12 people
    (`SPOT_TALK_MAX`; a walk-up talk elsewhere still holds 8). Alone in a ring nobody is connected. In the
    grouping a spot is a zone: people of one zone count as standing next to each other, so two who walk in
    while talking keep their room, and somebody a step outside the ring still joins by walking up.
  - A chip offers "sit": the nearest free seat (8 to 12 a spot), and a sitting pose the others see
    (`m: 3` in the position messages). Moving, or the same chip, gets one up. Decks and steps are walked onto.
  - Finding them: the map sheet opens on the map, scrolled to the visitor's dot, and lists the spots under it with how many are in each; a tap lands a few steps
    outside the ring, looking in. While people sit somewhere, a chip names the fullest spot ("2 at Picnic
    Lawn", "Go") in place of the nearest person. Somebody alone on the map is pointed at the list once.
- **Chat**: reaches people within 14 m and everybody of the spot one is in, translated into each reader's
  language.
- **Walking in** (`src/world/arrival.ts`, `src/world/divesky.ts`): no loading screen. On the tap that enters,
  the newcomer dives out of the sky like a comet and the camera falls with them, a few steps behind and over
  them: about five seconds, from high over a sea of cloud (the sky and the horizon in the picture at first),
  down through the cloud deck (the picture goes white, wisps tearing past), out under it with the square, the
  gate and the palace rushing up, and a landing with a flash, a ring over the paving and sparks (a rush of air
  and a thump when sound is on); then the view settles behind them, where it always is. The page connects to
  the world, and fetches the code for voice talks, while they fall: until the server has said where they
  land, the dive waits inside the clouds, however long that takes (a word about it after a while). Everybody
  falls in the same plain clothes and is in their own half a second after landing, with a puff of sparks. The
  buttons show and the visitor walks from the landing on. Everybody already inside sees a comet come down
  over the palace for each newcomer, low enough to be in the picture. Whoever walks in at the same time falls
  together: the page tells the server it is diving (`hello.fall`), the server tells everybody who is still in
  the air and for how long (`PlayerInfo.air`, for the five seconds of a dive), and on each diver's screen the
  others slide in beside them from over one shoulder, in the air where the falling camera sees them (up to
  six; their names over them), come down with them, and land each on their own spot. Each screen shows this
  on its own clock: somebody who tapped a second or two earlier or later is beside the visitor all the same.
  With less than a second and a half of the dive to go, a newcomer comes down the usual way instead. Not when
  coming back after a dropped connection, and not when the device asks for less motion (then the loading
  screen shows, as before). On a developer's machine `?intro=0` has newcomers simply stand there (QA uses
  it).
  - Its sound (`src/sound/rush.ts`, made with Web Audio, no files): a cool rush of air that follows the picture
    frame by frame. Three layers of one noise (the wind's body, the hiss of fast air over it, two whistles) that
    grow louder, higher and brighter as the ground comes up; heard from the tap on; muffled inside the clouds
    and wide open the moment the dive is through them; one swoosh from ear to ear with the roll; a flutter over
    all of it. A dive that waits in the clouds keeps blowing softly there. The landing cuts it off with the thump.
    It starts on the first frame on which the page may play sound, and stops when frames stop (the page behind
    another) or the sound is turned off. Only those who fall hear it: people on the ground see a newcomer's comet and get a line in
    the corner feed ("… walked in", a few seconds), no sound. `FireworkSound.sample()` draws
    the whole arrival as samples without playing it: the checks measure that, and save it as a WAV.
- **Finding people** (`session.goToPerson`, `shared/map.ts` `pointAround`): the entry screen says how many
  people are inside (`/instances`, shown only when somebody is). Inside, a chip announces whoever arrives, with
  a "go" button; far from everybody (60 m or more) a chip gives the distance to the nearest person instead.
  Within 60 m "go" walks over and stops 3 m short, which starts the talk. Farther, it jumps to a spot 11 m from
  them, facing them: in chat reach but outside the talk radius, so the last steps stay the visitor's own.
- **The day's question** (`src/daily.ts`): one of seven icebreakers, the same for everybody on a Seoul calendar
  day. It shows as a card while somebody is in chat reach; one tap sends it as an ordinary chat message
  (translated, and charged, like any other). Asked or closed, it stays away for the day (`localStorage`); when
  somebody else asks it, the card goes for that visit only.
- **Guestbook** (`server/notes.ts`, `shared/map.ts` `NOTE_BOARDS`, `src/world/noteboards.ts`): at each of the
  ten places stands a board (two posts, two ropes, a paper slip per note), some steps ahead of where the map
  drops a visitor. Within 14 m a chip opens the place's guestbook: the newest 30 notes, each in the reader's
  language with the original under it, and a box to leave one line (2 to 80 characters).
  - Rules, enforced by the world server: no links, addresses, handles or phone numbers; per person three notes a
    Seoul day and one per place (deleting one does not give the turn back); per network address 12 a day; only
    from beside the board (or, for the people of a picture taken there, from where they stood: see below). Guests may write.
  - Moderation: the writer can delete their own note. Anybody else can report one: it leaves the reporter's list
    at once, and everybody's once three people reported it (it stays in the file). The operator lists, hides,
    shows and deletes notes over HTTP (below).
  - Translation costs the reader nothing and is not counted against the free AI: a note is translated once per
    language and kept (Korean, English, Japanese and both Chinese when it is written, any other language when
    its first reader comes). Without the HashChat backend notes show as written.
  - Storage: `place-notes.json` in `SEOUL_DATA_DIR`, one guestbook for all copies of the map, the newest 300 notes
    per place, written every 15 seconds and at shutdown.
- **A picture together** (`src/world/photo.ts`, `src/ui/Camera.tsx`, `Engine.snapshot`, `photo` in the protocol):
  the camera button over the gestures opens the camera screen. The view swings round to the visitor's face, far
  enough off that whoever stands with them fits; an upright 3:4 frame is marked in the middle of the screen; drags
  and pinches turn and zoom it, a button looks over the shoulder instead, and nobody walks meanwhile.
  - The shutter goes to the world server, which tells everybody within 14 m (`PHOTO_RADIUS`), the photographer
    too: a 3 second countdown (theirs big in the frame, the others' in a line under the chips with whose picture
    it is). Whoever stands still turns to the camera, everybody in it cheers, the screen flashes.
  - No picture is uploaded. Every page in it draws its own copy from the photographer's view (`PhotoView`: where
    from, at what, the frame's angle): the 3D view is drawn once at up to 1080 px across, the names are written
    over the heads, a strip under it says "Hash Seoul" with the day and Seoul's time. A JPEG, 1080 × 1586.
  - The photographer's opens by itself in a sheet: save or share (the phone's share sheet, which has "save
    image"; a download where there is none; a long press on the picture works too) and retake. The others get a
    chip, "A photo with …", that opens their copy.
  - It leads to the guestbook: under the picture is the box of the guestbook nearest to where it was taken. For
    10 minutes (`PHOTO_NOTE_MS`) the people of a picture may leave their line there from where they stand; the
    other rules hold (one per place, three a day, no links). Such a note carries a small camera in the list.
  - One picture per person every 5 seconds.
- **Talking aloud with an AI passer-by** (`SEOUL_BOTS` > 0; `server/instance.ts` `npcTalks`): a visitor with their
  microphone on who stands (not walks) within 3.5 m of a passer-by, and is in no talk with people, gets a talk of their own with
  them (`voice-seoul-<copy>-npc<id>`, `TalkState.npc`). The passer-by stops, turns to them and says hello. The
  interpreter hears the visitor in that room as in any talk; the page sends each finished sentence on (`npc_say`),
  the passer-by answers with GPT-6 Luna (as for typed chat: HashChat `POST /api/internal/seoul/npc-line`) and the line is spoken with Gemini TTS, each passer-by in
  their own voice (HashChat `POST /api/internal/seoul/npc-tts`, sent to the page as `npc_voice`, a whole clip).
  The page does not send on what its microphone hears while that clip plays. It ends when the visitor walks 8 m
  off, when people come near (their talk wins), or after 20 to 25 quiet seconds (then not again for 30 s). A guest
  pays a second of free AI per second in it for 30 s after each thing they say (a passer-by who only stopped by
  them costs nothing); with interpretation off, no free AI left
  or an older HashChat there is no such talk (or no voice, only the written line). Not more than 40 spoken lines
  a minute per copy of the map.
- **Visit counts** (`server/attendance.ts`, `GET /internal/attendance?date=` for the operator): who is in, per
  hour, with no account id, name, ticket or address kept. Each visit also keeps how it came in: `via` (our link pages
  add `photo`, `note`, `invite`, `gift`, `heart`; a link posted elsewhere can carry its own, `?via=threads` or
  `?utm_source=`; none is `direct`) and `ref`, the host of the site the visitor came from (a link page passes on its
  own referrer). The report's `sources` counts each day's visitors by both, by their first visit that day. The page
  drops the tag from its address once inside, and sends it on its first connection only.
  Each visit also keeps what it did (`server/activity.ts`): metres walked (teleports left out), seconds with the
  mic on, the places it reached (landmarks, the square's sights, the gathering spots) and how often it tried each
  thing (chat, a word to a passer-by, photo, heart, note, pastry, ride, jump, emote, invite, the stage's screen). No
  words or positions are kept. The report adds `activity` (the day's totals) and `visits` (one line per visit).
- **Free AI** (`server/ai-budget.ts`): a guest has 10 minutes. An interpreted talk costs one second per second,
  a translated chat message 3 seconds for each reader (not for the sender). When it is used up: interpretation and translation stop (voice and chat
  go on), and a sheet asks to sign in, which opens the HashChat app download. A signed-in HashChat member has no
  limit here. Used seconds are kept per guest (and per network address, as a ceiling) in `SEOUL_DATA_DIR`.
- **Tickets** (`server/ticket.ts`): HashChat signs who is entering (`POST /api/seoul/ticket`: a member when
  signed in, else a guest tied to the browser). The world server checks it with the same secret.
- **Servers**: one process holds up to 20 copies of the map ("Seoul 01", ...), 50 people each. Newcomers go to
  the fullest copy with room; `?i=<n>` names one. It must run as one replica.

## Inside HashChat

Open the page with `?embed=1` and, for a signed-in user, the ticket in the fragment:

```
https://<hash-seoul>/?embed=1#ticket=<ticket from POST /api/seoul/ticket>
```

In embed mode nothing offers the app download: signing in and leaving are the host's job. The page tells its
host (`window.parent`):

| `postMessage` | When |
| --- | --- |
| `{ source: 'hash-seoul', type: 'ready' }` | The visitor is in the world. |
| `{ source: 'hash-seoul', type: 'need_login' }` | A guest's free AI is used up, or they tapped sign in. |
| `{ source: 'hash-seoul', type: 'close' }` | The visitor left the world (the leave button). |

Outside HashChat the same moments show the download sheet (App Store on an iPhone, Google Play on Android, both
on a computer) and an "open the app" link (`mingle://seoul`).

## Settings

World server (`server/config.ts`):

| Variable | Meaning |
| --- | --- |
| `PORT` (4311), `HOST` | Where it listens. |
| `SEOUL_TICKET_SECRET` | Shared with HashChat. Required in production; empty means everybody is a guest without a ticket (local only). |
| `HASHCHAT_API_URL`, `SEOUL_INTERNAL_SECRET` | HashChat's address and the secret for `/api/internal/seoul/*`. Empty: no voice, no translation. |
| `ALLOWED_ORIGINS` | Comma-separated page origins allowed to connect. Empty: any. |
| `SEOUL_STATIC_DIR` | The built page (`dist`). Set, the world server serves it too: one process is the whole service. |
| `SEOUL_DATA_DIR` | Where guests' used AI seconds and the guestbook are kept across restarts. Empty: memory only. |
| `SEOUL_GUEST_AI_LIMIT_SEC` (600), `SEOUL_GUEST_AI_IP_FACTOR` (6) | The free allowance, and how many allowances one network address may use in a day (0: no ceiling). |
| `SEOUL_INSTANCE_CAPACITY` (50), `SEOUL_MAX_INSTANCES` (20) | People per map copy, and how many copies. |
| `SEOUL_BOTS` (0) | AI passers-by per copy (they chat, and talk aloud with a visitor whose microphone is on). `SEOUL_DEBUG=1` adds `GET /debug`. |
| `SEOUL_WEATHER` (`met`), `SEOUL_WEATHER_UA` | Seoul's weather for the sky: MET Norway every ten minutes, `off`, or a fixed kind (`rain`, `snow`, ...); the name the server gives the service. |

HashChat (`mingle-app`): `SEOUL_TICKET_SECRET`, `SEOUL_INTERNAL_SECRET`, and `SEOUL_WEB_ORIGINS` (comma-separated
page origins allowed to ask for a ticket; empty allows only `localhost`). Without `SEOUL_TICKET_SECRET` the
ticket route answers 503 and nothing else in the app changes.

The operator's guestbook requests go to the world server with header `x-seoul-internal-secret` (the value of
`SEOUL_INTERNAL_SECRET`; without it they answer 401):

```bash
curl -H "x-seoul-internal-secret: $SEOUL_INTERNAL_SECRET" https://<world server>/internal/notes   # every note, with reports and hidden ones
curl -X POST -H "x-seoul-internal-secret: $SEOUL_INTERNAL_SECRET" https://<world server>/internal/notes/<id>/hide   # or /show, /delete
```

`show` also clears the note's reports. Each of the three is written to the file at once.

Page (build time): `VITE_HASHCHAT_API` (HashChat's address, for tickets) and `VITE_SEOUL_SERVER` (the world
server; default: the page's own address, or port 4311 on a developer's machine).

## Production

```bash
pnpm build && pnpm build:server
NODE_ENV=production SEOUL_STATIC_DIR=dist SEOUL_TICKET_SECRET=... SEOUL_INTERNAL_SECRET=... \
  HASHCHAT_API_URL=https://... ALLOWED_ORIGINS=https://... SEOUL_DATA_DIR=/data pnpm start
```

One replica, with a volume for `SEOUL_DATA_DIR`. `Dockerfile` builds both into one image (`--build-arg
VITE_HASHCHAT_API=...`; it listens on 8100 and keeps its data in `/data`).

Deployed (12-12) on the team's Windows PC at `https://hashseoul-win.minglelabs.app`, against the HashChat
production app on Railway: `scripts/hashchat-win/seoul-deploy.sh` (see `docs/hashchat-windows-selfhost-handoff.md`).

Weather: `SEOUL_WEATHER` (`met`, the default, reads MET Norway every ten minutes; `off`; or a fixed kind such as
`rain`) and `SEOUL_WEATHER_UA` (how the server names itself to the service).

## Checks

```bash
pnpm typecheck
pnpm test         # unit: map and gathering spots, proximity, AI clock, guestbook, tickets, the instance, static files, copy tables
pnpm qa           # a phone-sized Chrome walks the whole thing against a stand-in backend
pnpm qa:voice     # the same with the real local stack: two visitors talk, captions are translated
```

`pnpm qa` builds the page, starts its own servers (ports 4410–4421; `QA_PORT_BASE=4510` moves them, for a second worktree's QA at the same time) and drives a headless Chrome at 375×812
with touch input: entry (and its count of people inside), the dive a newcomer comes in with (at once on the tap, waiting in the clouds for a slow server, their own clothes after landing; two who walk in a second apart falling beside each other), walking, walls, the arrival and nearest-person chips,
talk radius, forming a party (its colour, the speaker list) and turning auto voice off, chat and translation, the day's question, emotes, the keyboard, the free-AI sheet and gate, the
store links per phone, the guestbook (leaving a note, reading it translated, its limits, reporting, the
operator's requests, deleting), the gathering spots (arriving at each, the ring, sitting down and getting up,
one talk and one chat across a spot, the counts, the chips that lead there, the map's list under the map), the sky, the Christmas
market and fireworks, the royal guard, the giving berries, the graphics setting (and getting WebGL back), map, servers, settings, reconnecting, embed mode, tickets, bots,
other screen sizes and eight languages. It writes `qa/out/report.md`, screenshots in `qa/out/shots/` and logs in
`qa/out/logs/`. `--only=<word>` (or `a|b`) runs matching checks, `--headed` shows the browser.

`pnpm qa:voice` starts `dev:stack` on its own ports (4410–4421, LiveKit 7990) and gives each visitor a
microphone made from a recorded sentence (macOS `say`), so no real microphone or speaker is used. It calls the
real speech and translation providers for about two minutes.

## Not done yet

- A HashChat member's interpreted minutes here are free; charging Hash for them is not wired.
- Guests' used seconds live in a file on the world server, not in HashChat's database.
- The HashChat app has no entry to this page yet (lounge tab, `mingle://seoul`, handing the ticket over).
- Once a guest's free AI is used up the page stops showing captions and their interpretation is switched off, but
  the interpreter still sends captions to the room while another reader has it on.
- The guestbook lives in a file on the world server, like the used seconds; nobody is told when a note is
  reported, and the operator has HTTP requests only, no screen. Notes are not checked for abusive words: links
  and contacts are refused, the rest is left to reports and the operator.
- Donations: the "Donate" button is off; card or in-app payment and where the money goes are not wired. Hearts
  are a count only.
- Seats are first come and picked by each page: two people tapping "sit" in the same instant can land on one
  cushion. The demo visitors do not use the gathering spots.
