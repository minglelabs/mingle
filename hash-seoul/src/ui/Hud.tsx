// Everything on top of the 3D view while walking around: the two pills at the
// top, who you are talking with, the conversation, the message box, the
// gestures and the walking stick.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, useMemo } from 'react';
import { CHAT_MAX, EMOTES, instanceLabel, type Emote } from '../../shared/protocol.ts';
import { SPOTS } from '../../shared/map.ts';
import { KPOP_VIDEOS } from '../../shared/kpop.ts';
import { youtubeId } from '../../shared/youtube.ts';
import { dailyQuestionKey } from '../daily.ts';
import { copyLanguage, t, type CopyKey } from '../i18n/copy.ts';
import { givingName } from '../../shared/giving.ts';
import { session, store } from '../session.ts';
import { lineLanguages, useStore, type Line } from '../store.ts';
import { nextSpeakers, type SpeakerEntry } from '../speakers.ts';
import { useStatusBottom } from './Sheets.tsx';
import { Joystick } from './Joystick.tsx';
import { meetupText, useSeoulNow } from './Meetup.tsx';
import { MEETUP, meetup } from '../../shared/seoul.ts';
import { CarouselIcon, PlayListIcon, SearchIcon, SitIcon, StandIcon, CameraIcon, CloseIcon, HeartIcon, LeaveIcon, MapIcon, MicIcon, MicOffIcon, PeopleIcon, SendIcon, SettingsIcon, SmileIcon, PartyIcon, SoundOffIcon, SoundOnIcon, TranslateIcon } from './icons.tsx';

const EMOTE_GLYPH: Record<Emote, string> = { bow: '🙇', heart: '💛', laugh: '😆', cheer: '🎉', thumb: '👍', cry: '😭' };

/** Up to here the nearest person is in sight and the visitor is told to walk up; farther, they are offered the way there. */
const IN_SIGHT = 60;
/** A nudge chip (where people are) is up this long, then stays away this long (the owner: no standing chips). */
const NUDGE_MS = 6_000;
const NUDGE_AGAIN_MS = 5 * 60_000;

/** Whether the nudge `key` (null: none applies) is on screen now: its first few seconds, again after a long while. */
function useNudge(key: string | null): boolean {
  const at = useStore(store, (state) => (key ? state.nudged[key] : undefined));
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!key) return;
    const time = Date.now();
    const last = store.get().nudged[key];
    if (last === undefined || time - last > NUDGE_AGAIN_MS) store.set({ nudged: { ...store.get().nudged, [key]: time } });
    setNow(time);
    // (Again when its time is forgotten, e.g. the record cleared: it comes up afresh.)
  }, [key, at === undefined]);
  useEffect(() => {
    if (at === undefined) return;
    const left = at + NUDGE_MS - Date.now();
    if (left <= 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), left + 50);
    return () => window.clearTimeout(timer);
  }, [at]);
  return key !== null && at !== undefined && now >= at && now - at < NUDGE_MS;
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Where the visitor has landed, said once as they arrive: the map's name, and
 * (for whoever came for "Seoul") what it is to the city. It fades by itself and
 * takes no touches.
 */
let titledFor: number | null = null;
function PlaceTitle() {
  // Once an arrival, from the landing on (the buttons are already there, unseen, during the dive);
  // not again when the camera screen gives the view back.
  const arriving = useStore(store, (state) => state.arriving);
  const meId = store.get().me?.id ?? null;
  const [shown, setShown] = useState(titledFor !== meId);
  useEffect(() => {
    if (arriving || !shown) return;
    titledFor = meId;
    const timer = window.setTimeout(() => setShown(false), 4600);
    return () => window.clearTimeout(timer);
  }, [arriving, shown, meId]);
  if (!shown || arriving) return null;
  return (
    <div className="place-title" data-testid="place-title" role="status">
      <strong>{t('arrive.place')}</strong>
      <span>{t('arrive.about')}</span>
    </div>
  );
}

function TopBar() {
  const me = useStore(store, (state) => state.me);
  const people = useStore(store, (state) => state.people);
  const soundOn = useStore(store, (state) => state.soundOn);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // A touch anywhere else shuts the menu, and is only that: the world under it does not hear of it (no walking there).
  useEffect(() => {
    if (!open) return;
    const down = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node | null)) return;
      setOpen(false);
      event.stopPropagation();
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [open]);
  return (
    <div className="top">
      {/* One button on the left: the place and how many are here. A tap opens what used to stand in a row (map, people, invite, leave). */}
      <div className="pill menu-pill" ref={menuRef}>
        <button type="button" className="server-button" aria-expanded={open} aria-label={t('hud.menu')} data-testid="open-menu" onClick={() => setOpen(!open)}>
          <span className="server-where">
            <span className="server-place" data-testid="place-name">{t('hud.place')}</span>
            <span className="server-name">{t('hud.server', { n: instanceLabel(me?.instance ?? 0) })}</span>
          </span>
          <span className="server-people">
            <PeopleIcon />
            {people}
          </span>
        </button>
        {open && (
          <>
            <div className="menu-list" data-testid="menu-list" onClick={() => setOpen(false)}>
              <button type="button" data-testid="open-map" onClick={() => session.openSheet('map')}>
                <MapIcon />
                {t('hud.map')}
              </button>
              <button type="button" data-testid="open-servers" onClick={() => session.openSheet('servers')}>
                <PeopleIcon />
                {t('hud.server', { n: instanceLabel(me?.instance ?? 0) })} · {t('hud.people', { n: people })}
              </button>
              <button type="button" data-testid="open-pastries" onClick={() => session.openPastryLog()}>
                <span className="menu-emoji" aria-hidden="true">🐟</span>
                {t('pastry.log')}
              </button>
              <button type="button" data-testid="invite-link" onClick={() => session.shareInvite()}>
                <PartyIcon />
                {t('hud.invite')}
              </button>
              <button type="button" data-testid="leave" onClick={() => session.openSheet('leave')}>
                <LeaveIcon />
                {t('hud.leave')}
              </button>
            </div>
          </>
        )}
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
  const autoVoice = useStore(store, (state) => state.autoVoice);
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
  const gift=useStore(store,s=>s.gift);
  const bread=useStore(store,s=>s.bread);
  const korean=useStore(store,s=>s.profile.lang==='ko');
  const berry = useStore(store, (state) => state.berry);
  const hearts = useStore(store, (state) => state.hearts);
  const moved = useStore(store, (state) => state.moved);
  const spot = useStore(store, (state) => state.spot);
  const dressHint = useStore(store, (state) => state.dressHint);
  const carousel = useStore(store, (state) => state.carousel);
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
  const free = !carousel && !talk && !spot && hintSeen;
  const far = !carousel && !talk && hintSeen && people > 1 && nearest >= IN_SIGHT && nearest < Infinity;
  // People sitting together somewhere win over the nearest person: one way to people at a time.
  const nudgeKey = free && gatherId ? `gather:${gatherId}` : far ? 'find' : null;
  const nudge = useNudge(nudgeKey);
  // The meetup is on and the visitor is not at it: a few seconds' way there, once in a while.
  const seoulNow = useSeoulNow(30_000);
  const meeting = meetup(seoulNow);
  const meetNudge = useNudge(meeting.on && hintSeen && !carousel && !talk && spot !== MEETUP.spot ? `meetup:${meeting.startsAt}` : null);
  const invite=useStore(store,s=>s.invite);
  const inviteName=useStore(store,s=>s.visitors.find(p=>p.id===s.invite)?.name);
  const translating=useStore(store,s=>s.translating);
  const [shown,setShown]=useState(false);
  const approach=!shown&&autoVoice&&!carousel&&!talk&&hintSeen&&people>1&&nearest>14&&nearest<IN_SIGHT;
  useEffect(()=>{if(approach){const timer=setTimeout(()=>setShown(true),1800);return ()=>clearTimeout(timer)}},[approach]);
  // A picture somebody near took with the visitor in it, not looked at yet.
  const photoBy = useStore(store, (state) => (state.photo && !state.photo.seen && !state.photo.mine ? state.photo.by : ''));

  const names = talk ? (talk.names.length <= 2 ? talk.names.join(', ') : `${talk.names.slice(0, 2).join(', ')} ${t('talk.more', { n: talk.names.length - 2 })}`) : '';
  const guest = kind === 'guest';
  const left = ai.limitSec === null ? 0 : ai.limitSec - ai.usedSec;

  // One thing at a time under the top bar: the first of these that applies (the owner: too many notices at once).
  const context: ReactNode =
    soundBlocked ? (
      <button type="button" className="chip warn" onClick={() => session.unblockSound()}>
        <SoundOnIcon />
        {t('hud.sound')}
      </button>
    ) : photoBy ? (
      <button type="button" className="chip find photo" data-testid="photo-chip" onClick={() => session.openPhoto()}>
        <CameraIcon size={18} />
        <span className="find-text">{t('photo.taken', { name: photoBy })}</span>
        <span className="find-go">{t('photo.view')}</span>
      </button>
    ) : gift ? (
      <button className="chip find" data-testid="gift-open" onClick={()=>session.openSheet('gift')}>🎁 {gift.name}</button>
    ) : invite !== null ? (
      <button type="button" className="chip find" onClick={()=>session.openSheet('party')}>✉ {inviteName} · {t('party.join')}</button>
    ) : berry && moved ? (
      <button type="button" className="chip find give" data-testid="give-chip" onClick={() => session.openGive()}>
        <HeartIcon />
        <span className="find-text">{givingName(copyLanguage())}</span>
        <span className="find-go">{hearts?.given ? t('give.view') : t('give.go')}</span>
      </button>
    ) : bread ? (
      <button className="chip find" data-testid="bread-stall" onClick={()=>session.openSheet('bread')}>🐟 {korean?'붕어빵':'Boong-Uh-Pang'}</button>
    ) : dressHint && !talk ? (
      <button type="button" className="chip find" data-testid="dress-chip" onClick={() => session.openDress()}>
        <span aria-hidden="true">👕</span>
        <span className="find-go">{t('hint.dress')}</span>
      </button>
    ) : !carousel && !talk && !hintSeen ? (
      <div className="chip hint">{t('hint.move')}</div>
    ) : meetNudge ? (
      <button type="button" className="chip find" data-testid="meetup-chip" onClick={() => session.goToSpot(MEETUP.spot)}>
        <span className="live-dot" />
        <span className="find-text">{meetupText(meeting, seoulNow)}</span>
        <span className="find-go">{t('meetup.go')}</span>
      </button>
    ) : nudge && free && gatherId ? (
      /* People sitting together somewhere: that is where to go, rather than to the nearest person. A few seconds only. */
      <button type="button" className="chip find" data-testid="gather-chip" onClick={() => session.goToSpot(gatherId)}>
        <span className="live-dot" />
        <span className="find-text">{t('spots.gathered', { name: t(`spot.${gatherId}` as CopyKey), n: gatherPeople })}</span>
        <span className="find-go">{t('find.go')}</span>
      </button>
    ) : nudge && far ? (
      /* The nearest person is out of sight: one tap goes there. A few seconds only. */
      <button type="button" className="chip find" data-testid="find-chip" onClick={() => session.goToPerson()}>
        <PeopleIcon />
        <span className="find-text">{t('find.nearest', { m: Math.round(nearest / 10) * 10 })}</span>
        <span className="find-go">{t('find.go')}</span>
      </button>
    ) : null;

  return (
    <div className="status">
      <ArrivalFeed inTalk={!!talk} />
      {reconnecting && <div className="chip warn">{t('toast.reconnecting')}</div>}
      {talk && (
        <div className={`chip talk${voice === 'on' ? ' live' : ''}${talk.party ? ' pinned' : ''}`} data-testid="talk-chip">
          <span className="talk-dot" />
          <span className="talk-text">{!voiceOffered ? t('talk.textOnly', { names }) : voice === 'connecting' ? t('talk.connecting') : t('talk.with', { names })}</span>
          {voiceOffered && voice === 'on' && (
            <button type="button" onClick={()=>session.toggleTranslation()} className={interpreting?'badge on':'badge'} data-testid="interpret-badge" aria-pressed={translating}>
              <TranslateIcon/>{translating?t('talk.interpretOn'):t('talk.interpretOff')}
            </button>
          )}
          {/* A party: the talk stays on however far apart its people walk (up to 8). */}
          <button
            type="button"
            className={talk.party ? 'talk-pin on' : 'talk-pin'}
            aria-pressed={!!talk.party}
            aria-label={t('party.join')}
            data-testid="pin-button"
            onClick={() => (talk.party ? session.openSheet('party') : session.togglePin())}
          >
            <PartyIcon />
            {t('party.join')} {talk.party?.length}
          </button>
        </div>
      )}
      {!autoVoice && (
        <button type="button" className="chip quiet" data-testid="quiet-chip" onClick={() => session.setAutoVoice(true)}>
          <span aria-hidden="true">🔇</span>
          <span className="find-text">{t('quiet.chip')}</span>
          <span className="find-go">{t('quiet.turnOn')}</span>
        </button>
      )}
      {/* The free minutes matter while talking: only then is their clock up. Once they are gone it is not held up: the sign-in sheet said so when they ran out, and says so again on each press of the translation button. */}
      {guest && ai.available && talk && !ai.exhausted && (
        <button type="button" className={ai.exhausted ? 'chip ai done' : left <= 60 ? 'chip ai low' : 'chip ai'} data-testid="ai-chip" onClick={() => session.openSheet(ai.exhausted ? 'gate' : 'ai')}>
          <TranslateIcon />
          {ai.exhausted ? t('ai.done') : t('ai.free', { time: clock(left) })}
        </button>
      )}
      {context}
      {nearbyChat > 0 && !dailyDone && !typing && <DailyQuestion />}
    </div>
  );
}

/**
 * The day's question, offered while somebody is close enough to read it. One tap asks it.
 * Up for a few seconds only, then gone for this visit (the owner: no standing cards); unasked, it comes back next visit.
 */
function DailyQuestion() {
  useEffect(() => {
    const timer = window.setTimeout(() => store.set({ dailyDone: true }), NUDGE_MS);
    return () => window.clearTimeout(timer);
  }, []);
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
 * Every line in two languages: the reader's own big on top, the other small
 * under it. Words in the reader's language come first with their second
 * language (Korean, or English for Korean) under them; words in another come
 * as their translation, with the words as said under it. Nothing moves when
 * the translation comes ("translating…" holds its place meanwhile).
 */
function LineView({ line, faint }: { line: Line; faint?: boolean }) {
  const readerLang = useStore(store, (state) => state.profile.lang);
  // Somebody of the visitor's party: their lines in the party colour.
  const party = useStore(store, (state) => !line.mine && !!state.talk?.party?.includes(line.from));
  const { main, sub, subWaiting } = lineLanguages(line, readerLang);
  // The words as said are the live, still changing part of a spoken line.
  const saidIsMain = main === line.text;
  const mainClass = ['line-main', main === null ? 'waiting' : '', line.pending && saidIsMain ? 'pending' : ''].filter(Boolean).join(' ');
  const subText = sub ?? (subWaiting ? t('chat.translating') : null);
  const subClass = ['line-sub', sub === null ? 'waiting' : '', line.pending && !saidIsMain ? 'pending' : ''].filter(Boolean).join(' ');
  return (
    <div className={['line', line.mine ? 'mine' : '', party ? 'party' : '', faint ? 'faint' : ''].filter(Boolean).join(' ')} data-testid="chat-line" data-via={line.via}>
      <button type="button" disabled={line.mine} className="line-name" onClick={e=>{
        e.stopPropagation();session.goToPerson(line.from)
      }}>{line.via==='voice'&&<MicIcon size={12}/>}{line.name}</button>
      <span className={mainClass}>{main ?? t('chat.translating')}</span>
      {subText !== null && <span className={subClass}>{subText}</span>}
    </div>
  );
}

/**
 * Who is heard right now, on the right side (as in a game's voice chat), the
 * visitor too: a mic that ripples and the name, the party in its colour.
 * Somebody who stops fades out after a moment. Hidden while the chat log is
 * open or the keyboard is up.
 */
function SpeakerList({ hidden }: { hidden: boolean }) {
  const speakers = useStore(store, (state) => state.speakers);
  const party = useStore(store, (state) => state.talk?.party);
  const meId = useStore(store, (state) => state.me?.id);
  const [entries, setEntries] = useState<SpeakerEntry[]>([]);
  const statusBottom = useStatusBottom(entries.length > 0);
  useEffect(() => setEntries((previous) => nextSpeakers(previous, speakers, Date.now())), [speakers]);
  // The ones fading out leave by themselves.
  useEffect(() => {
    if (!entries.some((entry) => !entry.speaking)) return;
    const timer = window.setTimeout(() => setEntries((previous) => nextSpeakers(previous, store.get().speakers, Date.now())), 300);
    return () => window.clearTimeout(timer);
  }, [entries]);
  if (!entries.length) return null;
  return (
    <div className={hidden ? 'speakers hidden' : 'speakers'} role="status" aria-label={t('speakers.title')} data-testid="speakers" style={{ '--status-bottom': `${statusBottom}px` } as CSSProperties}>
      {entries.map((entry) => (
        <div
          key={entry.id}
          className={['speaker', entry.speaking ? 'on' : 'gone', entry.id === meId ? 'me' : party?.includes(entry.id) ? 'party' : ''].filter(Boolean).join(' ')}
          data-testid="speaker"
          data-player={entry.id}
        >
          <span className="speaker-mic">
            <MicIcon size={13} />
          </span>
          <span className="speaker-name">{entry.name}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Only the newest line appears briefly.
 * A touch on it, or on the chat field, opens the whole log; a touch anywhere
 * else shuts it again.
 */
function ChatLog({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const lines = useStore(store, (state) => state.lines);
  const scrollRef = useRef<HTMLDivElement>(null);
  const latest=lines.at(-1)?.id;
  const [recent,setRecent]=useState<string>();
  const follow=useRef(true);
  useEffect(()=>{
    if(!latest)return;
    setRecent(latest);
    const timer=setTimeout(()=>setRecent(undefined),1800);
    return ()=>clearTimeout(timer);
  },[latest]);
  useLayoutEffect(()=>{
    if(!open)follow.current=true;
    const el=scrollRef.current;
    if(el&&follow.current)el.scrollTop=el.scrollHeight;
  },[open,lines]);
  const visible=open?lines:lines.filter(l=>l.id===recent).slice(-1);
  // Nothing said yet: nothing to show, open or not.
  if(!visible.length)return null;
  return (
    <div ref={scrollRef} onScroll={e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.clientHeight-el.scrollTop<36}} className={open ? 'log expanded' : 'log'} data-testid="chat-log" data-open={open ? '1' : undefined} onClick={open ? undefined : onOpen}>
      {visible.map((line, index) => (
        <LineView key={line.id} line={line} faint={!open && index < visible.length - 1} />
      ))}
    </div>
  );
}

function ChatBar({ onFocusChange }: { onFocusChange: (focused: boolean) => void }) {

  const micOn = useStore(store, (state) => state.micOn);
  const speaking = useStore(store, (state) => state.selfSpeaking && state.micOn && state.voice === 'on');
  const voiceOffered = useStore(store, (state) => state.voiceOffered);
  const inputRef = useRef<HTMLInputElement>(null);
  // The text is kept in the input itself, not in React state: re-rendering a field mid-composition breaks Korean and Japanese typing.
  const [hasText, setHasText] = useState(false);
  const composing=useRef(false);
  useEffect(() => {
    const focusChat = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.isComposing ||
          event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest('input,textarea,select,button,a,[contenteditable],[role="button"]')) return;
      const state = store.get();
      if (state.sheet || state.arriving || state.reconnecting || state.camera || state.hit) return;
      event.preventDefault();
      inputRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', focusChat);
    return () => window.removeEventListener('keydown', focusChat);
  }, []);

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
        if(!composing.current)submit();
      }}
    >
      {voiceOffered && (
        <button
          type="button"
          className={['round mic', micOn ? 'on' : '', speaking ? 'speaking' : ''].filter(Boolean).join(' ')}
          aria-label={t('hud.mic')}
          aria-pressed={micOn}
          data-testid="toggle-mic"
          data-speaking={speaking ? '1' : undefined}
          onClick={() => session.toggleMic()}
        >
          {micOn ? <MicIcon /> : <MicOffIcon />}
        </button>
      )}
      <input
        ref={inputRef}
        className="chat-input"
        data-testid="chat-input"
        name="message"
        onTouchEnd={(event) => {
          // An iPhone pans the whole page up to show a field it is about to type in, then the world is put back:
          // the square jumps (the owner). A field that is far above the screen at that moment needs no panning,
          // so it is focused there and comes back once the keyboard is on its way up.
          const field = event.currentTarget;
          if (!IOS || document.activeElement === field) return;
          event.preventDefault();
          field.style.transform = 'translateY(-8000px)';
          field.focus({ preventScroll: true });
          window.setTimeout(() => {
            field.style.transform = '';
          }, 300);
        }}
        maxLength={CHAT_MAX}
        placeholder={t('chat.placeholder')}
        onCompositionStart={()=>{composing.current=true}}
        onCompositionEnd={()=>{composing.current=false}}
        onKeyDown={e=>{
          e.stopPropagation();
          if(e.key!=='Enter')return;
          if(e.nativeEvent.isComposing||e.keyCode===229)return e.preventDefault();
          // Enter on an empty field lets go of it (Enter took it, Enter gives it back). The send button is off then, so the form would not hear of it.
          if(!e.currentTarget.value.trim()){e.preventDefault();e.currentTarget.blur()}
        }}
        autoComplete="off"
        autoCorrect="off"
        enterKeyHint="send"
        onInput={(event) => setHasText(event.currentTarget.value.trim().length > 0)}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
      />
      <button type="submit" className="round send" aria-label={t('chat.send')} data-testid="chat-send" disabled={!hasText} onPointerDown={(event) => event.preventDefault()}>
        <SendIcon />
      </button>
    </form>
  );
}

/** In a place with seats: sit down, or get up. Over the camera button, by the thumb (the owner: not among the notices at the top). */
function SeatButton() {
  const spot = useStore(store, (state) => state.spot);
  const seated = useStore(store, (state) => state.seated);
  const riding = useStore(store, (state) => state.carousel);
  const keys = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  // By the carousel: on and off its horses, from the same place as a seat (and the same key).
  if (riding) {
    return (
      <button type="button" className={riding === 'riding' ? 'round seat seated' : 'round seat'} data-testid="ride-chip" onClick={() => session.toggleRide()}>
        <CarouselIcon />
        <span>{t(riding === 'riding' ? 'ride.off' : 'ride.on')}{keys ? ' (X)' : ''}</span>
      </button>
    );
  }
  // Before the busking stage everybody stands: here the place's button puts another video on the screen.
  if (spot === 'busking' && !seated) {
    return (
      <button type="button" className="round seat" data-testid="screen-open" onClick={() => session.openScreen()}>
        <PlayListIcon />
        <span>{t('screen.put')}</span>
      </button>
    );
  }
  if (!spot && !seated) return null;
  return (
    <button type="button" className={seated ? 'round seat seated' : 'round seat'} data-testid="spot-chip" onClick={() => session.sitOrStand()}>
      {seated ? <StandIcon /> : <SitIcon />}
      <span>{seated ? t('spot.stand') : t('spot.sit')}{keys ? ' (X)' : ''}</span>
    </button>
  );
}

/**
 * The stage's video, on the stage's screen up in the square (the engine lays this box over it every frame): YouTube's
 * own player, playing for everybody in the zone from where it is by now. Only inside the zone; nothing comes up
 * before the eyes for it (the owner, 2026-12-17).
 */
export function StageVideo() {
  const spot = useStore(store, (state) => state.spot);
  const screen = useStore(store, (state) => state.screen);
  const frame = useRef<HTMLIFrameElement>(null);
  const inside = spot === 'busking';
  // Where the video is by now, read once when it is put up: the player keeps its own time after that.
  const from = useMemo(() => (screen ? Math.max(0, Math.floor((Date.now() - screen.since) / 1000)) : 0), [screen, inside]);
  const video = inside ? screen?.video : undefined;
  // The player tells this page how long the video is (YouTube's embed messages), and the page tells the server,
  // which moves the screen on when it is over.
  useEffect(() => {
    if (!video) return;
    let told = false;
    const listen = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), YOUTUBE_ORIGIN);
    const heard = (event: MessageEvent) => {
      if (told || event.origin !== YOUTUBE_ORIGIN || typeof event.data !== 'string') return;
      try {
        const duration = Number((JSON.parse(event.data) as { info?: { duration?: unknown } }).info?.duration);
        if (duration > 0) {
          told = true;
          session.screenLength(video, duration);
        }
      } catch {
        // not the player's
      }
    };
    window.addEventListener('message', heard);
    const timer = window.setInterval(listen, 1000);
    return () => {
      window.removeEventListener('message', heard);
      window.clearInterval(timer);
    };
  }, [video]);
  if (!video || !screen) return null;
  return (
    <iframe
      ref={frame}
      key={screen.video + screen.since}
      title="YouTube"
      data-testid="screen-video"
      src={`${YOUTUBE_ORIGIN}/embed/${screen.video}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&start=${from}&origin=${encodeURIComponent(location.origin)}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

/**
 * In the busking zone, from the place's button over the camera button (SeatButton): the list to put another video
 * on the stage's screen (the video itself plays up on the screen, StageVideo), and one field to look for a video or
 * paste a link. A pick goes on for everybody and the list goes away again. The talk goes on under it.
 */
function StageScreen({ hidden }: { hidden: boolean }) {
  const spot = useStore(store, (state) => state.spot);
  const screen = useStore(store, (state) => state.screen);
  const open = useStore(store, (state) => state.screenOpen);
  const found = useStore(store, (state) => state.screenFound);
  const [text, setText] = useState('');
  const inside = spot === 'busking';
  useEffect(() => {
    if (!inside) session.closeScreen();
  }, [inside]);
  if (!inside || hidden || !open) return null;
  const items = found ? found.items : KPOP_VIDEOS;
  return (
    <div className="stage-screen" data-testid="stage-screen">
      {screen && (
        <div className="stage-now" data-testid="screen-now">
          <span className="stage-now-title">{screen.title || 'YouTube'}</span>
          <span className="stage-now-by">{screen.by ? t('screen.by', { name: screen.by }) : t('screen.playlist')}</span>
        </div>
      )}
      <form
        className="stage-link"
        onSubmit={(event) => {
          event.preventDefault();
          if (session.screenInput(text) && youtubeId(text)) {
            setText('');
            session.closeScreen();
          }
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <input type="search" enterKeyHint="search" value={text} placeholder={t('screen.find')} autoCapitalize="off" autoCorrect="off" spellCheck={false} data-testid="screen-link" onChange={(event) => setText(event.target.value)} />
        <button type="submit" className="button primary" data-testid="screen-play" aria-label={t('screen.find')} disabled={!text.trim()}>
          <SearchIcon />
        </button>
        <button type="button" className="stage-shut" data-testid="screen-shut" aria-label={t('screen.shut')} onClick={() => session.closeScreen()}>
          ✕
        </button>
      </form>
      <div className="stage-list" data-testid="screen-list">
        <div className="stage-list-head">
          {found ? (
            <button type="button" className="stage-back" data-testid="screen-popular" onClick={() => { setText(''); session.screenPopular(); }}>
              ‹ {t('screen.popular')}
            </button>
          ) : (
            <span>{t('screen.popular')}</span>
          )}
        </div>
        {items === null ? (
          <div className="stage-list-note"><span className="spinner" /></div>
        ) : items.length === 0 ? (
          <div className="stage-list-note">{t(found?.failed ? 'screen.failed' : 'screen.none')}</div>
        ) : (
          items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.id === screen?.video ? 'stage-item on' : 'stage-item'}
              data-testid="screen-item"
              data-video={item.id}
              onClick={() => {
                session.setScreen(item.id);
                session.closeScreen();
              }}
            >
              <span className="stage-thumb">
                <img src={`https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`} alt="" loading="lazy" />
                <span className="stage-len">{clock(item.sec)}</span>
              </span>
              <span className="stage-item-text">
                <span className="stage-item-title">{item.title}</span>
                <span className="stage-item-sub">{item.channel}{item.views ? ` · ${t('screen.views', { n: shortCount(item.views) })}` : ''}</span>
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

const YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com';

/** A view count as people say it in the page's language: 21억, 2.1B, 21億. */
function shortCount(n: number): string {
  try {
    return new Intl.NumberFormat(copyLanguage(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  } catch {
    return String(n);
  }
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

/** An iPhone or iPad (an iPad says it is a Mac, with a touch screen). */
const IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

/**
 * The part of the screen the on-screen keyboard leaves: its top (a phone
 * scrolls the page up to show the field) and height. null when no keyboard is up.
 */
function useKeyboardView() {
  const [view, setView] = useState<{height: number} | null>(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let width = window.innerWidth;
    let fullHeight = window.innerHeight;
    let locked = false;
    let shortSince = 0;
    let timer = 0;
    const update = () => {
      const editing = document.activeElement?.matches('input:not([type=checkbox]),textarea,[contenteditable=true]');
      const height = Math.round(viewport?.height ?? window.innerHeight);
      const top = Math.max(0, Math.round(viewport?.offsetTop ?? 0));
      if (width !== window.innerWidth) {
        width = window.innerWidth;
        fullHeight = window.innerHeight;
      }
      // Some WebViews resize the layout viewport too. Keep the pre-focus
      // canvas dimensions until the keyboard has finished closing.
      locked = !!editing || (locked && (height < fullHeight - 80 || top > 0));
      // A taller page is taken at once. A shorter one only once it has stayed so: an iPhone's page is still
      // short for a moment after the keyboard has gone, and the world must not shrink and grow back with it.
      if (!locked) {
        if (window.innerHeight >= fullHeight) {
          fullHeight = window.innerHeight;
          shortSince = 0;
        } else if (!shortSince) {
          shortSince = performance.now();
          window.setTimeout(update, 1300);
        } else if (performance.now() - shortSince > 1200) {
          fullHeight = window.innerHeight;
          shortSince = 0;
        }
      } else shortSince = 0;
      const active = locked && (height < fullHeight || top > 0);
      // The world keeps its full height through all of it (the keyboard covers its foot).
      root.classList.toggle('kbw', active || window.innerHeight < fullHeight - 40);
      root.style.setProperty('--world-height', fullHeight + 'px');
      root.style.setProperty('--vv-top', top + 'px');
      root.style.setProperty('--vv-height', height + 'px');
      root.classList.toggle('kb', active);
      setView(old => active ? (old?.height === height ? old : {height}) : null);
    };
    const blur = () => {
      update();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { locked = false; update(); }, 650);
    };
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', blur);
    window.addEventListener('resize', update);
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', blur);
      window.removeEventListener('resize', update);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      root.classList.remove('kb');
      for (const key of ['--world-height','--vv-top','--vv-height']) root.style.removeProperty(key);
    };
  }, []);
  return view;
}

export function Hud() {
  const [typing, setTyping] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const view = useKeyboardView();
  const bottomRef = useRef<HTMLDivElement>(null);
  /** When the last touch inside the log or the chat bar began (a blur right after it is not "done typing"). */
  const touchedInsideAt = useRef(0);

  // A touch outside the log and the chat bar shuts the log (and puts the keyboard away).
  useEffect(() => {
    const down = (event: PointerEvent) => {
      const target = event.target as Node | null;
      const bottom = bottomRef.current;
      if (!bottom || !target) return;
      const log = bottom.querySelector('.log');
      const bar = bottom.querySelector('.chatbar');
      if (log?.contains(target) || bar?.contains(target)) {
        touchedInsideAt.current = Date.now();
        return;
      }
      setLogOpen(false);
      const field = document.activeElement;
      if (field instanceof HTMLInputElement && bar?.contains(field)) field.blur();
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, []);

  const className = ['hud', typing ? 'typing' : '', view ? 'keyboard' : '', view && view.height < 380 ? 'cramped' : ''].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <TopBar />
      <PlaceTitle />
      <Status />
      <SpeakerList hidden={logOpen || typing} />
      <StageScreen hidden={logOpen || typing} />
      <div ref={bottomRef} className="bottom">
        <ChatLog open={logOpen} onOpen={() => setLogOpen(true)} />
        <div className="controls">
          <Joystick />
          <div className="side">
            <SeatButton />
            <button type="button" className="round photo" aria-label={t('photo.button')} data-testid="photo-button" onClick={() => session.openCamera()}>
              <CameraIcon />
            </button>
            <Emotes />
          </div>
        </div>
        <ChatBar
          onFocusChange={(focused) => {
            setTyping(focused);
            if (focused) setLogOpen(true);
            // The keyboard put away (its "done" key, or the page): the log shuts too, unless the log itself was touched.
            else if (Date.now() - touchedInsideAt.current > 600) setLogOpen(false);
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
