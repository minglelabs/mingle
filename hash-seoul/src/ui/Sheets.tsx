// The bottom sheets: map, server picker, settings, a place's guestbook, the
// free-AI explanation, the sign-in gate and the HashChat download that follows it.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { INSTANCE_CAPACITY, LANGUAGES, MAX_INSTANCES, NAME_MAX, NOTES_SHOWN, NOTE_MAX, NOTE_MIN, instanceLabel, type PlaceNote } from '../../shared/protocol.ts';
import { PLACES, SPOTS } from '../../shared/map.ts';
import { guardDuty, seoulClock } from '../../shared/seoul.ts';
import { APP_DEEP_LINK, PARENT_APP_NAME, SERVICE_NAME, STORE_URL, config, platform } from '../config.ts';
import { copyLanguage, t, type CopyKey } from '../i18n/copy.ts';
import { session, store } from '../session.ts';
import { useStore } from '../store.ts';
import { MAP_VIEW } from '../world/ground.ts';
import { SPOT_COLORS } from '../world/spots.ts';
import { LookPicker } from './LookPicker.tsx';
import { CountryPicker } from './CountryPicker.tsx';
import { AppleIcon, CameraIcon, CheckIcon, CloseIcon, HeartIcon, PeopleIcon, PlayIcon, TranslateIcon } from './icons.tsx';
import { GIVING, givingName } from '../../shared/giving.ts';
import { QUALITY_SETTINGS } from '../world/quality.ts';

function Sheet({ title, children, onClose, testId, tall }: { title?: string; children: ReactNode; onClose: () => void; testId: string; tall?: boolean }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className={tall ? 'sheet tall' : 'sheet'} role="dialog" aria-modal="true" aria-label={title} data-testid={testId} onClick={(event) => event.stopPropagation()}>
        <div className="sheet-grip" />
        {title && (
          <div className="sheet-head">
            <h2>{title}</h2>
            <button type="button" className="icon-button" aria-label={t('close')} data-testid="sheet-close" onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- map

/**
 * The map first (scrolled so the visitor's own dot is in the middle), and
 * under it the gathering spots. Opened from the spots chip, it starts at the
 * list instead.
 */
function MapSheet({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [dots, setDots] = useState<Array<{ id: number; x: number; z: number; mine: boolean }>>([]);
  const spotCounts = useStore(store, (state) => state.spotCounts);

  useEffect(() => {
    const canvas = canvasRef.current;
    const source = session.engine?.mapCanvas;
    if (canvas && source) {
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.getContext('2d')?.drawImage(source, 0, 0);
    }
    const update = () => setDots(session.engine?.people() ?? []);
    update();
    const timer = window.setInterval(update, 600);
    // Where the map starts: around the visitor, or (from the spots chip) at the list.
    const focus = session.takeMapFocus();
    const frame = window.requestAnimationFrame(() => {
      if (focus === 'spots') {
        listRef.current?.scrollIntoView({ block: 'start' });
        return;
      }
      const scroll = scrollRef.current;
      const me = session.engine?.self();
      if (!scroll || !me) return;
      const at = ((me.z - MAP_VIEW.z0) / (MAP_VIEW.z1 - MAP_VIEW.z0)) * scroll.scrollHeight;
      scroll.scrollTop = Math.max(0, at - scroll.clientHeight / 2);
    });
    return () => {
      window.clearInterval(timer);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const left = (x: number) => `${((x - MAP_VIEW.x0) / (MAP_VIEW.x1 - MAP_VIEW.x0)) * 100}%`;
  const top = (z: number) => `${((z - MAP_VIEW.z0) / (MAP_VIEW.z1 - MAP_VIEW.z0)) * 100}%`;

  return (
    <Sheet title={t('map.title')} onClose={onClose} testId="sheet-map" tall>
      <SkyNow />
      <p className="sheet-note">{t('map.hint')}</p>
      <div className="map-scroll" ref={scrollRef} data-testid="map-scroll">
        <div className="map">
          <canvas ref={canvasRef} />
          {SPOTS.map((spot) => (
            <span key={spot.id} className="map-spot" style={{ left: left(spot.x), top: top(spot.z), '--spot': SPOT_COLORS[spot.id] } as CSSProperties} />
          ))}
          {dots.map((dot) => (
            <span key={dot.id} className={dot.mine ? 'map-dot mine' : 'map-dot'} style={{ left: left(dot.x), top: top(dot.z) }} />
          ))}
          {PLACES.map((place, index) => (
            <button
              key={place.id}
              type="button"
              className={index % 2 === 0 ? 'map-place' : 'map-place flip'}
              style={{ left: left(place.labelX), top: top(place.labelZ) }}
              data-testid={`place-${place.id}`}
              onClick={() => session.goTo(place.id)}
            >
              {t(`place.${place.id}` as CopyKey)}
            </button>
          ))}
        </div>
      </div>
      <h3 className="spots-title" ref={listRef}>
        {t('spots.title')}
      </h3>
      <p className="sheet-note">{t('spots.hint')}</p>
      <div className="spots" data-testid="spot-list">
        {SPOTS.map((spot) => {
          const count = spotCounts[spot.id] ?? 0;
          return (
            <button key={spot.id} type="button" className={count > 0 ? 'spot-card live' : 'spot-card'} style={{ '--spot': SPOT_COLORS[spot.id] } as CSSProperties} data-testid={`spot-${spot.id}`} onClick={() => session.goToSpot(spot.id)}>
              <span className="spot-name">{t(`spot.${spot.id}` as CopyKey)}</span>
              <span className="spot-count">{count > 0 ? t('spots.people', { n: count }) : t('spots.empty')}</span>
            </button>
          );
        })}
      </div>
      <p className="sheet-note sky-credit">{t('sky.credit')}</p>
    </Sheet>
  );
}

/** "Seoul now 21:40 · Snow -2°C": the moment and the weather the sky is showing. */
function SkyNow() {
  const sky = session.engine?.skyNow();
  if (!sky) return null;
  const clock = seoulClock(sky.at);
  const time = `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`;
  const temp = sky.weather.temp === null ? '' : ` ${Math.round(sky.weather.temp)}°C`;
  // The royal guard: changing now (with a way there), or when it next does today.
  const duty = guardDuty(session.engine?.seoulNow() ?? sky.at);
  return (
    <>
      <p className="sheet-note sky-now" data-testid="sky-now">
        {t('sky.now', { time, weather: t(`sky.${sky.weather.kind}` as CopyKey) + temp })}
      </p>
      {duty.ceremony !== null ? (
        <button type="button" className="sheet-note guard-now" data-testid="guard-now" onClick={() => session.goTo('gwanghwamun')}>
          {t('guard.now')} <b>{t('guard.go')}</b>
        </button>
      ) : duty.next !== null ? (
        <p className="sheet-note guard-next" data-testid="guard-next">
          {t('guard.next', { time: `${duty.next}:00` })}
        </p>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- giving

function BreadSheet({onClose,gift:given}:{onClose:()=>void;gift?:{name:string;cream:boolean;gid?:number}}){
  const ko=useStore(store,s=>s.profile.lang==='ko');
  const visitors=useStore(store,s=>s.visitors);
  // Held from the start: the store lets go of it at the first bite.
  const [gift]=useState(given);
  const [thanked,thank]=useState(false);
  // The visitors here, then the AI passers-by nearest first.
  const friends=useMemo(()=>session.giftable(),[visitors]);
  const delivery=useStore(store,s=>s.delivery);
  const [cream,choose]=useState(gift?.cream??false);
  const [stage,setStage]=useState(gift?2:0);
  const [sharing,share]=useState(false);
  const sent=sharing&&delivery==='sent';
  const waiting=sharing&&delivery==='sending';
  useEffect(()=>{
    if(stage!==1)return;
    const timer=setTimeout(()=>setStage(2),1600);
    return ()=>clearTimeout(timer);
  },[stage]);
  const titles=ko?['어떤 맛으로 구워 드릴까요?','노릇노릇 굽고 있어요','따뜻할 때 드세요!','한 입 더?','잘 먹었습니다!']:['Pick a filling','Baking…','Fresh from the griddle!','One more bite?','Delicious!'];
  return <Sheet title={ko?'광화문 붕어빵':'Boong-Uh-Pang'} testId="sheet-bread" onClose={onClose}>
    <div className="sheet-body center">
      <svg className={'pastry step'+stage} viewBox="0 0 240 128" aria-hidden="true">
        <ellipse cx="120" cy="112" rx="90" ry="7" fill="#b77b4022"/>
        {stage<4&&<g stroke="#91451b" strokeWidth="4" fill={stage===1?'#ffe6a2':'#eda447'}>
          {stage<3&&<path d="M166 62Q205 30 219 33L210 64L219 98Q192 93 166 68Z"/>}
          <ellipse cx="109" cy="63" rx="78" ry="44"/>
          <path d="M87 24Q116 65 87 102M52 73Q63 84 75 70" fill="none"/>
          <circle cx="63" cy="53" r="5" fill="#53290d"/>
          {[0,1,2].map(i=><path key={i} d={'M'+(106+i*22)+' 44q18 8 0 18q18 9 0 19'} fill="none"/>)}
          {stage===3&&<><ellipse cx="164" cy="62" rx="17" ry="28" fill={cream?'#fff0a4':'#782e31'}/><circle cx="190" cy="60" r="30" fill="white" stroke="none"/></>}
        </g>}
        {stage===4&&<text x="120" y="87" fontSize="70" textAnchor="middle">😋</text>}
      </svg>
      <strong>{sent?(ko?'따끈한 선물이 도착했어요!':'Gift delivered!'):titles[stage]}</strong>
      {gift&&<p>{gift.name} · {cream?(ko?'슈크림':'Custard'):(ko?'팥':'Red bean')}</p>}
      <p>{ko?'한 마리 0원 · 실제 결제 없음':'Free · No payment'}</p>
      {sent?<button className="button primary" onClick={onClose}>{ko?'광장으로':'Back to square'}</button>:stage===0?(ko?['팥 붕어빵','슈크림 붕어빵']:['Red bean','Custard']).map((f,i)=><button className={'button '+(i?'outline':'primary')} key={f} onClick={()=>{store.set({delivery:'idle'});choose(i===1);setStage(1)}}>{f}</button>)
       :stage===4?<>{gift?.gid&&<button className="button primary" data-testid="bread-thanks" disabled={thanked} onClick={()=>{thank(true);session.replyPastry(gift.gid,'thanks')}}>💛 {t(thanked?'pastry.thanked':'pastry.thank')}</button>}<button className={'button '+(gift?.gid?'outline':'primary')} onClick={onClose}>{ko?'광장으로':'Back to square'}</button></>
       :stage>1&&<button className="button primary" data-testid="bread-eat" disabled={waiting} onClick={()=>{if(gift&&stage===2){session.takePastry();session.replyPastry(gift.gid,'bite')}if(stage===3){session.emote('cheer');if(gift)session.replyPastry(gift.gid,'ate')}setStage(stage+1)}}>{ko?'한 입 먹기':'Take a bite'}</button>}
      {!gift&&stage===2&&!sent&&<section className="people-panel">
        <button data-testid="gift-link" onClick={()=>session.sharePastry(cream)}>💌 {t('bread.link')}</button>
        <button disabled={waiting} data-testid="gift-share" onClick={()=>share(!sharing)}>🎁 {ko?'친구에게 선물하기':'Give to a friend'}</button>
        {sharing&&<>
          {!friends.length&&<p>{ko?'광장에 다른 친구가 오면 보낼 수 있어요.':'Wait for another visitor to join.'}</p>}
          {delivery==='busy'&&<p>{ko?'아직 선물을 받을 수 없어요. 잠시 후 다시 시도해 주세요.':'Try again after the last gift is opened.'}</p>}
          {delivery==='left'&&<p>{ko?'친구가 떠났어요.':'Your friend left.'}</p>}
          {delivery==='away'&&<p>{ko?'붕어빵 가게 가까이에서 보내 주세요.':'Come closer to the stall.'}</p>}
          {friends.map(p=><div className="person" key={p.id}><strong>{p.name}{p.ai&&<span className="tag-ai inline">AI</span>}</strong><button disabled={waiting} data-testid={'gift-'+p.id} onClick={()=>session.sendPastry(p.id,cream)}>{ko?'보내기':'Send'}</button></div>)}
        </>}
      </section>}
    </div>
  </Sheet>;
}

/** The visitor's pastries, sent and got, and what became of each. */
function PastryLogSheet({ onClose }: { onClose: () => void }) {
  const rows = useStore(store, (state) => state.pastryLog);
  const when = (at: number) => {
    const clock = seoulClock(at);
    const today = seoulClock(Date.now());
    const two = (value: number) => String(value).padStart(2, '0');
    return `${clock.day === today.day && clock.month === today.month ? '' : `${clock.month}/${clock.day} `}${two(clock.hour)}:${two(clock.minute)}`;
  };
  return (
    <Sheet title={t('pastry.log')} onClose={onClose} testId="sheet-pastries" tall>
      <div className="sheet-body">
        {rows === null ? null : rows.length === 0 ? (
          <p className="sheet-note">{t('pastry.none')}</p>
        ) : (
          <ul className="pastry-log" data-testid="pastry-log">
            {rows.map((row) => {
              const last = row.replies.includes('thanks') ? 'thanks' : row.replies.includes('ate') ? 'ate' : row.replies.includes('bite') ? 'bite' : 'waiting';
              return (
                <li key={row.id} data-testid="pastry-row" data-sent={row.sent ? '1' : '0'} data-reply={last}>
                  <span className="pastry-fish" aria-hidden="true">{row.sent ? '🎁' : '🐟'}</span>
                  <span className="pastry-who">
                    <strong>
                      {t(row.sent ? 'pastry.to' : 'pastry.from', { name: row.name })}
                      {row.ai && <span className="tag-ai inline">AI</span>}
                    </strong>
                    <small>
                      {t(row.cream ? 'pastry.custard' : 'pastry.redbean')} · {when(row.at)}
                    </small>
                  </span>
                  <span className={`pastry-reply ${last}`}>
                    {row.replies.includes('thanks') && row.replies.includes('ate') ? `${t('pastry.ate')} · ${t('pastry.thanks')}` : t(`pastry.${last}` as CopyKey)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

function GiveSheet({ onClose }: { onClose: () => void }) {
  const hearts = useStore(store, (state) => state.hearts);
  const [publish,setPublish]=useState(false);
  const ko=useStore(store,s=>s.profile.lang==='ko');
  const rows=useStore(store,s=>s.heartRows);
  const count=useStore(store,s=>s.participants);
  const more=useStore(store,s=>s.moreHearts);
  const name = givingName(copyLanguage());
  return (
    <Sheet title={name} onClose={onClose} testId="sheet-give">
      <div className="sheet-body center">
        <div className="give-berry" aria-hidden="true">
          <HeartIcon size={56} />
        </div>
        <p>{t('give.body')}</p>
        <p className="give-count" data-testid="give-count">
          {t('give.count', { n: (hearts?.n ?? 0).toLocaleString() })}
        </p>
        {!hearts?.given&&<label><input type="checkbox" checked={publish} onChange={e=>setPublish(e.target.checked)}/>{ko?'기록에 닉네임 공개':'Show my nickname in the list'}</label>}
        {hearts?.given ? (
          <>
            <p className="give-done" data-testid="give-done">
              <CheckIcon />
              {t('give.added')}
            </p>
            <button type="button" className="button primary" data-testid="give-share" onClick={() => session.shareHeart()}>
              {t('share.link')}
            </button>
          </>
        ) : (
          <button type="button" className="button primary give-add" data-testid="give-add" disabled={!hearts} onClick={() => session.giveHeart(publish)}>
            <HeartIcon />
            {t('give.add')}
          </button>
        )}
        <button type="button" className="button outline" data-testid="give-pay" disabled={!GIVING.paymentsOpen}>
          {GIVING.paymentsOpen ? t('give.pay') : t('give.paySoon')}
        </button>
        <p className="sheet-note">{t('give.note')}</p>
        <details className="heart-history"><summary>{ko?'마음 기록 · 기록된 참여자':'Hearts · recorded participants'} {count}</summary>
          {rows.map(r=><p key={r.id}>{r.name||(ko?'익명':'Anonymous')} · {new Date(r.ts).toLocaleString()}</p>)}
          {more&&<button className="button outline" onClick={()=>session.loadHearts(rows.at(-1)?.id)}>{ko?'더 보기':'More'}</button>}
        </details>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- the guestbook

/** "3 minutes ago", in the reader's language. */
function ago(ts: number, lang: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - ts) / 1000));
  if (seconds < 60) return t('notes.now');
  try {
    const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    if (seconds < 3600) return format.format(-Math.floor(seconds / 60), 'minute');
    if (seconds < 86_400) return format.format(-Math.floor(seconds / 3600), 'hour');
    if (seconds < 86_400 * 30) return format.format(-Math.floor(seconds / 86_400), 'day');
    return new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'short', day: 'numeric' }).format(ts);
  } catch {
    return '';
  }
}

function NoteRow({ note, lang, now }: { note: PlaceNote; lang: string; now: number }) {
  // The first tap asks, the second does it: a slip of the finger neither deletes nor reports.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 3500);
    return () => window.clearTimeout(timer);
  }, [armed]);
  const act = () => {
    if (!armed) return setArmed(true);
    if (note.mine) session.deleteNote(note.id);
    else session.reportNote(note.id);
  };
  const label = note.mine ? (armed ? t('notes.deleteConfirm') : t('notes.delete')) : armed ? t('notes.reportConfirm') : t('notes.report');
  return (
    <li className={note.mine ? 'note mine' : 'note'} data-testid="note" data-mine={note.mine ? '1' : '0'}>
      <p className="note-text">{note.tr ?? note.text}</p>
      {note.tr && <p className="note-original">{note.text}</p>}
      <div className="note-foot">
        {note.photo && (
          <span className="note-photo" role="img" aria-label={t('notes.photo')} title={t('notes.photo')} data-testid="note-photo">
            <CameraIcon size={14} />
          </span>
        )}
        <span className="note-by">{note.name}</span>
        <span className="note-when">{ago(note.ts, lang, now)}</span>
        {note.mine && <span className="note-mine">{t('notes.mine')}</span>}
        {note.mine && (
          <button type="button" className="note-act" data-testid="note-share" onClick={() => session.shareNote(note.id)}>
            {t('share.link')}
          </button>
        )}
        <button type="button" className={armed ? 'note-act armed' : 'note-act'} data-testid={note.mine ? 'note-delete' : 'note-report'} onClick={act}>
          {label}
        </button>
      </div>
    </li>
  );
}

function NotesSheet({ onClose }: { onClose: () => void }) {
  const notes = useStore(store, (state) => state.notes);
  const lang = useStore(store, (state) => state.profile.lang);
  const total = useStore(store, (state) => (state.notes ? (state.noteCounts[state.notes.place] ?? 0) : 0));
  // The text is kept in the input itself (see the chat box): only its length is state.
  const inputRef = useRef<HTMLInputElement>(null);
  const [length, setLength] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const sent = notes?.sent ?? 0;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  // The writing box empties once the note is up, not before: a refused note stays there to be changed.
  useEffect(() => {
    if (inputRef.current) inputRef.current.value = '';
    setLength(0);
  }, [sent]);

  if (!notes) return null;
  return (
    <Sheet title={t('notes.title')} onClose={onClose} testId="sheet-notes" tall>
      <div className="winter-post">✦　🎄　{t(`place.${notes.place}` as CopyKey)}　💌　✦</div>
      <p className="sheet-note">{t('notes.sub', { place: t(`place.${notes.place}` as CopyKey) })}</p>
      {notes.canAdd === 'ok' ? (
        <form
          className="note-form"
          onSubmit={(event) => {
            event.preventDefault();
            session.leaveNote(inputRef.current?.value ?? '');
          }}
        >
          <input
            ref={inputRef}
            className="note-input"
            data-testid="note-input"
            name="note"
            maxLength={NOTE_MAX}
            placeholder={t('notes.placeholder')}
            autoComplete="off"
            enterKeyHint="send"
            onInput={(event) => setLength([...event.currentTarget.value.trim()].length)}
          />
          <button type="submit" className="note-submit" data-testid="note-submit" disabled={length < NOTE_MIN || notes.sending}>
            {t('notes.submit')}
          </button>
        </form>
      ) : (
        <p className="note-limit" data-testid="note-limit">
          {t(notes.canAdd === 'place' ? 'notes.err.place' : 'notes.err.limit')}
        </p>
      )}
      <p className="note-rule">
        <span>{t('notes.rule')}</span>
        {notes.canAdd === 'ok' && (
          <span className="note-count">
            {length}/{NOTE_MAX}
          </span>
        )}
      </p>
      {notes.items.length > 0 ? (
        <ul className="note-list" data-testid="note-list">
          {notes.items.map((note) => (
            <NoteRow key={note.id} note={note} lang={lang} now={now} />
          ))}
        </ul>
      ) : (
        <p className="note-empty" data-testid="notes-empty">
          {notes.loading ? t('notes.loading') : t('notes.empty')}
        </p>
      )}
      {total > notes.items.length && notes.items.length >= NOTES_SHOWN && <p className="note-rule">{t('notes.latest', { n: notes.items.length })}</p>}
    </Sheet>
  );
}

// ---------------------------------------------------------------- servers

/**
 * The picture just taken, to save or pass on, and under it the guestbook of the place it was taken at:
 * a picture leads straight to leaving a line there (no walk to the board for the people in it).
 */
function PhotoSheet({ onClose }: { onClose: () => void }) {
  const photo = useStore(store, (state) => state.photo);
  if (!photo) return null;
  return (
    <Sheet title={t('photo.title')} onClose={onClose} testId="sheet-photo" tall>
      <img className="photo-picture" src={photo.url} alt="" data-testid="photo-picture" />
      {photo.names.length > 0 && (
        <p className="photo-with" data-testid="photo-with">
          {t('photo.with', { names: photo.names.length <= 3 ? photo.names.join(', ') : `${photo.names.slice(0, 3).join(', ')} +${photo.names.length - 3}` })}
        </p>
      )}
      <div className="photo-actions">
        <button type="button" className="button primary" data-testid="photo-link" onClick={() => void session.sharePhotoLink()}>
          {t('photo.share')}
        </button>
        <button type="button" className="button outline" data-testid="photo-share" onClick={() => void session.sharePhoto()}>
          {t('photo.save')}
        </button>
        <button
          type="button"
          className="button outline"
          data-testid="photo-again"
          onClick={() => {
            onClose();
            session.openCamera();
          }}
        >
          {t('photo.again')}
        </button>
      </div>
    </Sheet>
  );
}

function PeoplePanel({mode}:{mode:'party'|'visitor'|'servers'}){
  const ko=useStore(store,s=>s.profile.lang==='ko');
  const list=useStore(store,s=>s.visitors);
  const party=useStore(store,s=>s.talk?.party);
  const invite=useStore(store,s=>s.invite);
  const selected=useStore(store,s=>s.visitor);
  const following=useStore(store,s=>s.following);
  const friends=useStore(store,s=>s.friends);
  const ai=useStore(store,s=>s.ai);
  const auto=useStore(store,s=>s.autoVoice);
  const on=useStore(store,s=>s.translating);
  const myName=useStore(store,s=>s.profile.name);
  const sender=list.find(p=>p.id===invite);
  const rows=mode==='visitor'?list.filter(p=>p.id===selected):mode==='party'?list.filter(p=>party?.includes(p.id)):list;
  return <section className="people-panel">
    <p>{ko?'파티원과는 멀리 떨어져도 음성 대화가 이어져요.':'Party voice stays connected across the square.'}</p>
    {mode!=='visitor'&&<div className="person"><strong>{rows.length+1} · {myName} ({ko?'나':'Me'})</strong>
      <button type="button" aria-pressed={on} data-testid="translation-switch" onClick={()=>session.toggleTranslation()}>{on?t('talk.interpretOn'):t('talk.interpretOff')} {ai.limitSec!==null&&clock(Math.max(0,ai.limitSec-ai.usedSec))}</button></div>}
    {!auto&&<button onClick={()=>session.setAutoVoice(true)}>{ko?'음성 대화 허용':'Allow voice'}</button>}
    {sender&&<div className="person">{sender.name}<button disabled={!auto} onClick={()=>session.partyAction('accept',sender.id)}>{ko?'초대 수락':'Accept'}</button><button onClick={()=>store.set({invite:null})}>{ko?'거절':'Decline'}</button></div>}
    {rows.map(p=><div key={p.id} className="person"><strong>{p.name}{friends.includes(p.id)&&<span className="note-mine" data-testid={'friend-'+p.id}>{ko?'친구':'Friend'}</span>}</strong>
      <button data-testid={'visit-'+p.id} onClick={()=>session.goToPerson(p.id)}>{t('find.go')}</button>
      <button data-testid={'follow-'+p.id} aria-pressed={following===p.id} onClick={()=>{if(following===p.id){session.stopFollowing();session.openSheet(null)}else session.follow(p.id)}}>{following===p.id?t('follow.stop'):t('follow.start')}</button>
      {!party?.includes(p.id)&&auto&&!p.quiet&&<button data-testid={'invite-'+p.id} onClick={()=>session.partyAction('invite',p.id)}>{ko?'파티 초대':'Invite'}</button>}
    </div>)}
    {mode==='visitor'&&!rows.length&&<p>{ko?'퇴장한 사용자예요.':'Visitor left'}</p>}
    {mode==='party'&&<div className="person"><button onClick={()=>session.openSheet('servers')}>{ko?'초대할 사람 보기':'Invite people'}</button>
      <button onClick={()=>{session.togglePin();session.openSheet(null)}}>{party?t('party.leave'):t('party.form')}</button></div>}
  </section>
}
function ServerSheet({ onClose }: { onClose: () => void }) {
  const instances = useStore(store, (state) => state.instances);
  const current = useStore(store, (state) => state.me?.instance ?? -1);
  const rows = instances.length ? instances : [];
  const canOpenNew = rows.length > 0 && rows.length < MAX_INSTANCES && rows.every((row) => row.people >= row.capacity * 0.6);
  return (
    <Sheet title={t('servers.title')} onClose={onClose} testId="sheet-servers">
      <div className="rows">
        <PeoplePanel mode="servers"/>
        {rows.map((row) => {
          const full = row.people >= row.capacity;
          return (
            <button key={row.index} type="button" className={row.index === current ? 'row current' : 'row'} disabled={full && row.index !== current} data-testid={`server-${row.index}`} onClick={() => void session.switchInstance(row.index)}>
              <span className="row-title">{t('hud.server', { n: instanceLabel(row.index) })}</span>
              <span className="row-meter">
                <i style={{ width: `${Math.min(100, (row.people / row.capacity) * 100)}%` }} />
              </span>
              <span className="row-count">
                <PeopleIcon />
                {row.people}/{row.capacity}
              </span>
              {row.index === current ? <span className="row-tag on">{t('servers.current')}</span> : full ? <span className="row-tag">{t('servers.full')}</span> : null}
            </button>
          );
        })}
        {canOpenNew && (
          <button type="button" className="row" onClick={() => void session.switchInstance(rows.length)}>
            <span className="row-title">{t('servers.new')}</span>
            <span className="row-count">
              <PeopleIcon />
              0/{INSTANCE_CAPACITY}
            </span>
          </button>
        )}
        {rows.length === 0 && <div className="row-empty">…</div>}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- settings

function Toggle({ label, sub, on, onChange, testId }: { label: string; sub?: string; on: boolean; onChange: () => void; testId: string }) {
  return (
    <button type="button" className="toggle-row" role="switch" aria-checked={on} data-testid={testId} onClick={onChange}>
      {sub ? (
        <span className="toggle-label">
          {label}
          <small>{sub}</small>
        </span>
      ) : (
        <span>{label}</span>
      )}
      <span className={on ? 'switch on' : 'switch'}>
        <i />
      </span>
    </button>
  );
}

const QUALITY_LABEL = { auto: 'settings.qualityAuto', high: 'settings.qualityHigh', medium: 'settings.qualityMedium', low: 'settings.qualityLow' } as const;

/** How much the 3D view draws: auto (measured on this device), or a tier the visitor picks. */
function QualityPicker() {
  const quality = useStore(store, (state) => state.quality);
  const tier = useStore(store, (state) => state.tier);
  return (
    <div className="quality-row" data-testid="setting-quality">
      <span>{t('settings.quality')}</span>
      <div className="segmented" role="radiogroup" aria-label={t('settings.quality')}>
        {QUALITY_SETTINGS.map((setting) => (
          <button key={setting} type="button" role="radio" aria-checked={quality === setting} className={quality === setting ? 'on' : ''} data-testid={`quality-${setting}`} onClick={() => session.setQuality(setting)}>
            {t(QUALITY_LABEL[setting])}
          </button>
        ))}
      </div>
      <small data-testid="quality-now">{quality === 'auto' ? t('settings.qualityNow', { tier: t(QUALITY_LABEL[tier]) }) : t('settings.qualityFixed')}</small>
    </div>
  );
}

function SettingsSheet({ onClose }: { onClose: () => void }) {
  const profile = useStore(store, (state) => state.profile);
  const nameLocked = useStore(store, (state) => state.nameLocked);
  const soundOn = useStore(store, (state) => state.soundOn);
  const translating=useStore(store,s=>s.translating);
  const micOn = useStore(store, (state) => state.micOn);
  const voiceOffered = useStore(store, (state) => state.voiceOffered);
  const autoVoice = useStore(store, (state) => state.autoVoice);
  const close = () => {
    // Whatever was changed is told to the server once, when the sheet closes.
    session.applyProfile();
    onClose();
  };
  return (
    <Sheet title={t('settings.title')} onClose={close} testId="sheet-settings" tall>
      <div className="sheet-body">
        <Toggle label={translating?t('talk.interpretOn'):t('talk.interpretOff')} on={translating} onChange={()=>session.toggleTranslation()} testId="setting-interpret" />
        <Toggle label={t('settings.sound')} on={soundOn} onChange={() => session.toggleSound()} testId="setting-sound" />
        {voiceOffered && <Toggle label={t('settings.mic')} on={micOn} onChange={() => session.toggleMic()} testId="setting-mic" />}
        <Toggle label={t('settings.autoVoice')} sub={t('settings.autoVoiceSub')} on={autoVoice} onChange={() => session.setAutoVoice(!autoVoice)} testId="setting-auto-voice" />
        <QualityPicker />
        <h3>{t('settings.profile')}</h3>
        <LookPicker look={profile.look} onChange={(look) => session.setProfile({ look })} />
        <div className="entry-fields">
          <label className="field">
            <span>{t('entry.name')}</span>
            <input name="nickname" value={profile.name} maxLength={NAME_MAX} disabled={nameLocked} autoComplete="nickname" onChange={(event) => session.setProfile({ name: event.target.value })} />
          </label>
          <label className="field">
            <span>{t('entry.lang')}</span>
            <select name="language" value={profile.lang} data-testid="setting-lang" onChange={(event) => session.setProfile({ lang: event.target.value })}>
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('entry.country')}</span>
            <CountryPicker value={profile.country} lang={profile.lang} onChange={(country) => session.setProfile({ country })} />
          </label>
        </div>
        {!config.embed && (
          <button type="button" className="app-card" data-testid="get-app" onClick={() => session.openSheet('download')}>
            <img src="/hamzzi.png" alt="" width={40} height={40} />
            <span>
              <b>{t('settings.getApp', { app: PARENT_APP_NAME })}</b>
              <small>{t('settings.getAppSub')}</small>
            </span>
          </button>
        )}
        <button type="button" className="button primary" data-testid="settings-save" onClick={close}>
          {t('settings.save')}
        </button>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- the free AI minutes, the gate, the download

function AiSheet({ onClose }: { onClose: () => void }) {
  const ai = useStore(store, (state) => state.ai);
  const left = ai.limitSec === null ? 0 : ai.limitSec - ai.usedSec;
  const share = ai.limitSec ? Math.max(0, Math.min(1, left / ai.limitSec)) : 0;
  return (
    <Sheet onClose={onClose} testId="sheet-ai">
      <div className="sheet-body center">
        <div className="sheet-emblem">
          <TranslateIcon size={26} />
        </div>
        <h2>{t('ai.sheetTitle', { time: clock(left) })}</h2>
        <div className="meter">
          <i style={{ width: `${share * 100}%` }} />
        </div>
        <p>{t('ai.sheetBody')}</p>
        <button type="button" className="button primary" data-testid="ai-login" onClick={() => session.login()}>
          {t('gate.login')}
        </button>
        <button type="button" className="button ghost" data-testid="ai-close" onClick={onClose}>
          {t('close')}
        </button>
      </div>
    </Sheet>
  );
}

function GateSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet onClose={onClose} testId="sheet-gate">
      <div className="sheet-body center">
        <img className="sheet-mascot" src="/hamzzi.png" alt="" width={84} height={84} />
        <h2>{t('gate.title')}</h2>
        <p>{t('gate.body')}</p>
        <button type="button" className="button primary" data-testid="gate-login" onClick={() => session.login()}>
          {t('gate.login')}
        </button>
        <button type="button" className="button ghost" data-testid="gate-later" onClick={onClose}>
          {t('gate.later')}
        </button>
      </div>
    </Sheet>
  );
}

function DownloadSheet({ onClose }: { onClose: () => void }) {
  const device = platform();
  const ios = (
    <a key="ios" className={device === 'android' ? 'button outline' : 'button primary'} href={STORE_URL.ios} target="_blank" rel="noopener noreferrer" data-testid="store-ios">
      <AppleIcon />
      {t('download.ios')}
    </a>
  );
  const android = (
    <a key="android" className={device === 'android' ? 'button primary' : 'button outline'} href={STORE_URL.android} target="_blank" rel="noopener noreferrer" data-testid="store-android">
      <PlayIcon />
      {t('download.android')}
    </a>
  );
  return (
    <Sheet onClose={onClose} testId="sheet-download">
      <div className="sheet-body center">
        <img className="sheet-mascot" src="/hamzzi.png" alt="" width={84} height={84} />
        <h2>{t('download.title', { app: PARENT_APP_NAME })}</h2>
        <p>{t('download.body', { app: PARENT_APP_NAME, service: SERVICE_NAME })}</p>
        <ul className="perks">
          {(['download.perk1', 'download.perk2', 'download.perk3'] as const).map((key) => (
            <li key={key}>
              <CheckIcon />
              {t(key)}
            </li>
          ))}
        </ul>
        {device === 'android' ? [android] : device === 'ios' ? [ios] : [ios, android]}
        {device !== 'desktop' && (
          <a className="button ghost" href={APP_DEEP_LINK} data-testid="open-app">
            {t('download.open')}
          </a>
        )}
      </div>
    </Sheet>
  );
}

function LeaveSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet onClose={onClose} testId="sheet-leave">
      <div className="sheet-body center">
        <h2>{t('leave.title')}</h2>
        {!config.embed && <p>{t('leave.body', { app: PARENT_APP_NAME })}</p>}
        <button type="button" className="button primary" data-testid="leave-stay" onClick={onClose}>
          {t('leave.stay')}
        </button>
        {!config.embed && (
          <button type="button" className="button outline" onClick={() => session.openSheet('download')}>
            {t('settings.getApp', { app: PARENT_APP_NAME })}
          </button>
        )}
        <button type="button" className="button ghost danger" data-testid="leave-go" onClick={() => session.leave()}>
          {t('leave.go')}
        </button>
      </div>
    </Sheet>
  );
}

export function Sheets() {
  const sheet = useStore(store, (state) => state.sheet);
  // Re-render when the language changes, so an open sheet switches too.
  useStore(store, (state) => state.profile.lang);
  const close = () => session.openSheet(null);
  switch (sheet) {
    case 'party':
    case 'visitor':
      return <Sheet title={sheet==='party'?t('party.join'):store.get().visitors.find(p=>p.id===store.get().visitor)?.name??'—'} testId="social-sheet" onClose={close}><div className="sheet-body"><PeoplePanel mode={sheet}/></div></Sheet>;
    case 'map':
      return <MapSheet onClose={close} />;
    case 'servers':
      return <ServerSheet onClose={close} />;
    case 'settings':
      return <SettingsSheet onClose={close} />;
    case 'ai':
      return <AiSheet onClose={close} />;
    case 'gate':
      return <GateSheet onClose={close} />;
    case 'download':
      return <DownloadSheet onClose={close} />;
    case 'leave':
      return <LeaveSheet onClose={close} />;
    case 'notes':
      return <NotesSheet onClose={close} />;
    case 'gift': return <BreadSheet gift={store.get().gift??undefined} onClose={close}/>;
    case 'pastries': return <PastryLogSheet onClose={close}/>;
    case 'bread': return <BreadSheet onClose={close}/>;
    case 'give':
      return <GiveSheet onClose={close} />;
    case 'photo':
      return <PhotoSheet onClose={close} />;
    default:
      return null;
  }
}

/** The bottom edge of the chips and cards under the top bar, while a notice is up: it must sit below them, however many there are. */
export function useStatusBottom(active: boolean): number {
  const [bottom, setBottom] = useState(0);
  useLayoutEffect(() => {
    const status = active ? document.querySelector('.status') : null;
    if (!status) return;
    const read = () => setBottom(status.getBoundingClientRect().bottom);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(status);
    return () => observer.disconnect();
  }, [active]);
  return bottom;
}

export function Toast() {
  const toast = useStore(store, (state) => state.toast);
  const sheetOpen = useStore(store, (state) => state.sheet !== null);
  const statusBottom = useStatusBottom(!!toast);
  if (!toast) return null;
  return (
    <div key={toast.id} className={sheetOpen ? 'toast over-sheet' : 'toast'} role="status" data-testid="toast" style={{ '--status-bottom': `${statusBottom}px` } as CSSProperties}>
      {toast.text}
    </div>
  );
}
