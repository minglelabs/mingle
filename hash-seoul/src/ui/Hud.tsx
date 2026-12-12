// Everything on top of the 3D view while walking around: the two pills at the
// top, who you are talking with, the conversation, the message box, the
// gestures and the walking stick.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CHAT_MAX, EMOTES, instanceLabel, type Emote } from '../../shared/protocol.ts';
import { SPOTS } from '../../shared/map.ts';
import { dailyQuestionKey } from '../daily.ts';
import { copyLanguage, t, type CopyKey } from '../i18n/copy.ts';
import { givingName } from '../../shared/giving.ts';
import { session, store } from '../session.ts';
import { useStore, type Line } from '../store.ts';
import { Joystick } from './Joystick.tsx';
import { ChevronDown, CloseIcon, HeartIcon, LeaveIcon, MapIcon, MicIcon, MicOffIcon, NoteIcon, PeopleIcon, SeatIcon, SendIcon, SettingsIcon, SmileIcon, SoundOffIcon, SoundOnIcon, TranslateIcon } from './icons.tsx';

const EMOTE_GLYPH: Record<Emote, string> = { bow: '🙇', heart: '💛', laugh: '😆', cheer: '🎉' };

/** Up to here the nearest person is in sight and the visitor is told to walk up; farther, they are offered the way there. */
const IN_SIGHT = 60;

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function TopBar() {
  const me = useStore(store, (state) => state.me);
  const people = useStore(store, (state) => state.people);
  const soundOn = useStore(store, (state) => state.soundOn);
  return (
    <div className="top">
      <div className="pill">
        <button type="button" className="icon-button" aria-label={t('hud.leave')} data-testid="leave" onClick={() => session.openSheet('leave')}>
          <LeaveIcon />
        </button>
        <button type="button" className="icon-button" aria-label={t('hud.map')} data-testid="open-map" onClick={() => session.openSheet('map')}>
          <MapIcon />
        </button>
        <button type="button" className="server-button" data-testid="open-servers" onClick={() => session.openSheet('servers')}>
          <span className="server-name">{t('hud.server', { n: instanceLabel(me?.instance ?? 0) })}</span>
          <span className="server-people">
            <PeopleIcon />
            {people}
          </span>
          <ChevronDown />
        </button>
      </div>
      <div className="pill">
        <button type="button" className="icon-button" aria-label={t('hud.sound')} aria-pressed={soundOn} data-testid="toggle-sound" onClick={() => session.toggleSound()}>
          {soundOn ? <SoundOnIcon /> : <SoundOffIcon />}
        </button>
        <button type="button" className="icon-button" aria-label={t('hud.settings')} data-testid="open-settings" onClick={() => session.openSheet('settings')}>
          <SettingsIcon />
        </button>
      </div>
    </div>
  );
}

/** Who the visitor is talking with, and whether the interpreter is on. */
function Status() {
  const talk = useStore(store, (state) => state.talk);
  const voice = useStore(store, (state) => state.voice);
  const voiceOffered = useStore(store, (state) => state.voiceOffered);
  const interpreting = useStore(store, (state) => state.interpreting);
  const ai = useStore(store, (state) => state.ai);
  const kind = useStore(store, (state) => state.me?.kind);
  const soundBlocked = useStore(store, (state) => state.soundBlocked);
  const reconnecting = useStore(store, (state) => state.reconnecting);
  const hintSeen = useStore(store, (state) => state.hintSeen);
  const nearest = useStore(store, (state) => state.nearest);
  const people = useStore(store, (state) => state.people);
  const nearbyChat = useStore(store, (state) => state.nearbyChat);
  const dailyDone = useStore(store, (state) => state.dailyDone);
  const typing = useStore(store, (state) => state.typing);
  const board = useStore(store, (state) => state.board);
  const berry = useStore(store, (state) => state.berry);
  const hearts = useStore(store, (state) => state.hearts);
  const moved = useStore(store, (state) => state.moved);
  const spot = useStore(store, (state) => state.spot);
  const seated = useStore(store, (state) => state.seated);
  const spotPeople = useStore(store, (state) => (state.spot ? (state.spotCounts[state.spot] ?? 1) : 0));
  const spotsSeen = useStore(store, (state) => state.spotsSeen);
  // Where people sit together right now: the fullest spot (the first of the list on a tie), as "id:people".
  const gathered = useStore(store, (state) => {
    let best = '';
    let most = 0;
    for (const entry of SPOTS) {
      const count = state.spotCounts[entry.id] ?? 0;
      if (count > most) {
        most = count;
        best = entry.id;
      }
    }
    return best ? `${best}:${most}` : '';
  });
  const [gatherId, gatherPeople] = gathered.split(':');
  const free = !talk && !spot && hintSeen;
  const boardNotes = useStore(store, (state) => (state.board ? (state.noteCounts[state.board] ?? 0) : 0));

  const names = talk ? (talk.names.length <= 2 ? talk.names.join(', ') : `${talk.names.slice(0, 2).join(', ')} ${t('talk.more', { n: talk.names.length - 2 })}`) : '';
  const guest = kind === 'guest';
  const left = ai.limitSec === null ? 0 : ai.limitSec - ai.usedSec;

  return (
    <div className="status">
      <ArrivalFeed inTalk={!!talk} />
      {reconnecting && <div className="chip warn">{t('toast.reconnecting')}</div>}
      {talk && (
        <div className={voice === 'on' ? 'chip talk live' : 'chip talk'} data-testid="talk-chip">
          <span className="talk-dot" />
          <span className="talk-text">{!voiceOffered ? t('talk.textOnly', { names }) : voice === 'connecting' ? t('talk.connecting') : t('talk.with', { names })}</span>
          {voiceOffered && voice === 'on' && (
            <span className={interpreting ? 'badge on' : 'badge'} data-testid="interpret-badge">
              <TranslateIcon />
              {interpreting ? t('talk.interpretOn') : t('talk.interpretOff')}
            </span>
          )}
        </div>
      )}
      {guest && ai.available && (
        <button type="button" className={ai.exhausted ? 'chip ai done' : left <= 60 ? 'chip ai low' : 'chip ai'} data-testid="ai-chip" onClick={() => session.openSheet(ai.exhausted ? 'gate' : 'ai')}>
          <TranslateIcon />
          {ai.exhausted ? t('ai.done') : t('ai.free', { time: clock(left) })}
        </button>
      )}
      {soundBlocked && (
        <button type="button" className="chip warn" onClick={() => session.unblockSound()}>
          <SoundOnIcon />
          {t('hud.sound')}
        </button>
      )}
      {!talk && !hintSeen && <div className="chip hint">{t('hint.move')}</div>}
      {!talk && hintSeen && people > 1 && nearest > 14 && nearest < IN_SIGHT && <div className="chip hint">{t('hint.approach')}</div>}
      {/* People sitting together somewhere: that is where to go, rather than to the nearest person. */}
      {free && gatherId && (
        <button type="button" className="chip find" data-testid="gather-chip" onClick={() => session.goToSpot(gatherId)}>
          <span className="live-dot" />
          <span className="find-text">{t('spots.gathered', { name: t(`spot.${gatherId}` as CopyKey), n: gatherPeople })}</span>
          <span className="find-go">{t('find.go')}</span>
        </button>
      )}
      {/* Alone on the map: there are places to sit and wait for company. Shown until looked at once. */}
      {free && !gatherId && people <= 1 && moved && !spotsSeen && (
        <button type="button" className="chip find spot" data-testid="spots-chip" onClick={() => session.openSpots()}>
          <SeatIcon />
          <span className="find-text">{t('spots.intro', { n: SPOTS.length })}</span>
          <span className="find-go">{t('spots.view')}</span>
        </button>
      )}
      {!talk && hintSeen && !(gatherId && !spot) && people > 1 && nearest >= IN_SIGHT && nearest < Infinity && (
        <button type="button" className="chip find" data-testid="find-chip" onClick={() => session.goToPerson()}>
          <PeopleIcon />
          <span className="find-text">{t('find.nearest', { m: Math.round(nearest / 10) * 10 })}</span>
          <span className="find-go">{t('find.go')}</span>
        </button>
      )}
      {/* Not on the arrival screen, where the board by the statue may already be in reach: first the visitor looks around. */}
      {board && moved && (
        <button type="button" className="chip find notes" data-testid="notes-chip" aria-label={`${t(`place.${board}` as CopyKey)} · ${t('notes.title')}`} onClick={() => session.openNotes()}>
          <NoteIcon />
          <span className="find-text">{boardNotes > 0 ? t('notes.chip', { n: boardNotes }) : t('notes.chipEmpty')}</span>
          <span className="find-go">{boardNotes > 0 ? t('notes.view') : t('notes.write')}</span>
        </button>
      )}
      {berry && moved && (
        <button type="button" className="chip find give" data-testid="give-chip" onClick={() => session.openGive()}>
          <HeartIcon />
          <span className="find-text">{hearts ? t('give.chip', { name: givingName(copyLanguage()), n: hearts.n.toLocaleString() }) : givingName(copyLanguage())}</span>
          <span className="find-go">{hearts?.given ? t('give.view') : t('give.go')}</span>
        </button>
      )}
      {spot && (
        <button type="button" className={seated ? 'chip find spot seated' : 'chip find spot'} data-testid="spot-chip" onClick={() => session.sitOrStand()}>
          <SeatIcon />
          <span className="find-text">{spotPeople > 1 ? t('spot.chip', { name: t(`spot.${spot}` as CopyKey), n: spotPeople }) : t(`spot.${spot}` as CopyKey)}</span>
          <span className="find-go">{seated ? t('spot.stand') : t('spot.sit')}</span>
        </button>
      )}
      {nearbyChat > 0 && !dailyDone && !typing && <DailyQuestion />}
    </div>
  );
}

/** The day's question, offered while somebody is close enough to read it. One tap asks it. */
function DailyQuestion() {
  return (
    <div className="daily" data-testid="daily">
      <button type="button" className="daily-ask" data-testid="daily-ask" onClick={() => session.askDaily()}>
        <span className="daily-label">{t('daily.label')}</span>
        <span className="daily-text">{t(dailyQuestionKey())}</span>
        <span className="daily-go">{t('daily.ask')}</span>
      </button>
      <button type="button" className="daily-close" aria-label={t('close')} data-testid="daily-close" onClick={() => session.closeDaily()}>
        <CloseIcon />
      </button>
    </div>
  );
}

/**
 * The words as said on top, and under them their translation: the line the
 * reader reads is the big one, and nothing moves when the translation comes
 * (a "translating…" row holds its place meanwhile).
 */
function LineView({ line }: { line: Line }) {
  const translation = line.translated ?? (line.waitingTranslation ? t('chat.translating') : null);
  const textClass = ['line-text', translation !== null ? 'source' : '', line.pending ? 'pending' : ''].filter(Boolean).join(' ');
  return (
    <div className={line.mine ? 'line mine' : 'line'} data-testid="chat-line" data-via={line.via}>
      <span className="line-name">
        {line.via === 'voice' && <MicIcon size={12} />}
        {line.name}
      </span>
      <span className={textClass}>{line.text}</span>
      {translation !== null && <span className={line.translated ? 'line-translated' : 'line-translated waiting'}>{translation}</span>}
    </div>
  );
}

function ChatLog({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const lines = useStore(store, (state) => state.lines);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());

  // Old lines fade out of the small log; the full one keeps them.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 2000);
    return () => window.clearInterval(timer);
  }, []);
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [lines, expanded]);

  const visible = expanded ? lines : lines.filter((line) => now - line.ts < 22_000 || line.pending).slice(-4);
  if (visible.length === 0) return null;
  return (
    <div ref={scrollRef} className={expanded ? 'log expanded' : 'log'} data-testid="chat-log" onClick={onToggle}>
      {visible.map((line) => (
        <LineView key={line.id} line={line} />
      ))}
    </div>
  );
}

function ChatBar({ onFocusChange }: { onFocusChange: (focused: boolean) => void }) {
  const nearbyChat = useStore(store, (state) => state.nearbyChat);
  const micOn = useStore(store, (state) => state.micOn);
  const voiceOffered = useStore(store, (state) => state.voiceOffered);
  const inputRef = useRef<HTMLInputElement>(null);
  // The text is kept in the input itself, not in React state: re-rendering a field mid-composition breaks Korean and Japanese typing.
  const [hasText, setHasText] = useState(false);
  const alone = nearbyChat === 0;

  const submit = () => {
    const input = inputRef.current;
    if (!input) return;
    if (session.sendChat(input.value)) {
      input.value = '';
      setHasText(false);
    }
    input.focus();
  };

  return (
    <form
      className="chatbar"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {voiceOffered && (
        <button type="button" className={micOn ? 'round mic on' : 'round mic'} aria-label={t('hud.mic')} aria-pressed={micOn} data-testid="toggle-mic" onClick={() => session.toggleMic()}>
          {micOn ? <MicIcon /> : <MicOffIcon />}
        </button>
      )}
      <input
        ref={inputRef}
        className="chat-input"
        data-testid="chat-input"
        name="message"
        maxLength={CHAT_MAX}
        placeholder={alone ? t('chat.placeholderAlone') : t('chat.placeholder')}
        disabled={alone}
        autoComplete="off"
        autoCorrect="off"
        enterKeyHint="send"
        onInput={(event) => setHasText(event.currentTarget.value.trim().length > 0)}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
      />
      <button type="submit" className="round send" aria-label={t('chat.send')} data-testid="chat-send" disabled={alone || !hasText} onPointerDown={(event) => event.preventDefault()}>
        <SendIcon />
      </button>
    </form>
  );
}

function Emotes() {
  const [open, setOpen] = useState(false);
  return (
    <div className={open ? 'emotes open' : 'emotes'}>
      {open &&
        EMOTES.map((emote) => (
          <button
            key={emote}
            type="button"
            className="round emote"
            aria-label={t(`emote.${emote}`)}
            data-testid={`emote-${emote}`}
            onClick={() => {
              session.emote(emote);
              setOpen(false);
            }}
          >
            {EMOTE_GLYPH[emote]}
          </button>
        ))}
      <button type="button" className="round emote-toggle" aria-label="emotes" aria-expanded={open} data-testid="emote-toggle" onClick={() => setOpen(!open)}>
        <SmileIcon />
      </button>
    </div>
  );
}

/** How far the on-screen keyboard pushes the bottom of the page up (iOS does not resize the layout for it). */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}

export function Hud() {
  const [typing, setTyping] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const inset = useKeyboardInset();
  const keyboard = typing && inset > 80;

  return (
    <div className={keyboard ? 'hud typing' : 'hud'} style={{ '--keyboard': `${inset}px` } as CSSProperties}>
      <TopBar />
      <Status />
      <div className="bottom">
        <ChatLog expanded={expanded} onToggle={() => setExpanded(!expanded)} />
        <div className="controls">
          <Joystick />
          <Emotes />
        </div>
        <ChatBar
          onFocusChange={(focused) => {
            setTyping(focused);
            session.setTyping(focused);
          }}
        />
      </div>
    </div>
  );
}

/** A car hit the visitor: the screen fades to dark with a line, and back once they stand on the sidewalk. */
export function HitCover() {
  const hit = useStore(store, (state) => state.hit);
  return (
    <div className={hit ? 'hit-cover on' : 'hit-cover'} data-testid="hit-cover" aria-hidden={!hit}>
      <span className="hit-text" role={hit ? 'status' : undefined}>
        {t('road.hit')}
      </span>
    </div>
  );
}

/**
 * Who just walked in, in the top right corner like a game's kill feed: the
 * newest on top, each line fading out by itself after a few seconds. A tap on
 * somebody out of earshot walks over to them (not during a talk, which it would end).
 */
function ArrivalFeed({ inTalk }: { inTalk: boolean }) {
  const feed = useStore(store, (state) => state.feed);
  if (feed.length === 0) return null;
  return (
    <div className="feed" data-testid="arrival-feed">
      {feed.map((entry) => {
        // The name stands out from the words around it, in every language's order.
        const [before, after] = t('find.arrived', { name: '\u0000' }).split('\u0000');
        const content = (
          <>
            <span className="feed-dot" />
            <span className="feed-text">
              {before}
              <b className="feed-name">{entry.name}</b>
              {after}
            </span>
            {!entry.near && !inTalk && <span className="feed-go">{t('find.go')}</span>}
          </>
        );
        const className = entry.gone ? 'feed-entry gone' : 'feed-entry';
        return !entry.near && !inTalk ? (
          <button key={entry.key} type="button" className={className} data-testid="arrival-entry" onClick={() => session.goToPerson(entry.id)}>
            {content}
          </button>
        ) : (
          <div key={entry.key} className={className} data-testid="arrival-entry">
            {content}
          </div>
        );
      })}
    </div>
  );
}
