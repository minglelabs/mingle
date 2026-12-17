// The page: the 3D world fills it, and one of the screens (entry, loading,
// the walking HUD, an error) sits on top.

import { useEffect, useRef, useState } from 'react';
import { config } from '../config.ts';
import { t } from '../i18n/copy.ts';
import { session, store } from '../session.ts';
import { useStore } from '../store.ts';
import { Engine } from '../world/engine.ts';
import { SCREEN_PX } from '../world/busking.ts';
import { Connecting, Entry, ErrorScreen } from './Entry.tsx';
import { CameraScreen, Flash, Shutter } from './Camera.tsx';
import { HitCover, Hud, StageVideo } from './Hud.tsx';
import { Sheets, Toast } from './Sheets.tsx';
import { NewYear } from './Meetup.tsx';

const RELOADED_KEY = 'hash-seoul:reloaded';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const [noWebGL, setNoWebGL] = useState(false);
  const phase = useStore(store, (state) => state.phase);
  const arriving = useStore(store, (state) => state.arriving);
  // The whole interface follows the visitor's language.
  const lang = useStore(store, (state) => state.profile.lang);
  // Framing a picture: the camera screen stands in for the walking controls.
  const camera = useStore(store, (state) => state.camera);

  useEffect(() => {
    const canvas = canvasRef.current;
    const tags = tagsRef.current;
    if (!canvas || !tags) return;
    let engine: Engine;
    try {
      engine = new Engine({
        canvas,
        overlay: tags,
        screen: screenRef.current ?? undefined,
        onPose: (pose) => session.onPose(pose),
        onBoard: (place, automatic) => {
          const state = store.get();
          if (state.phase !== 'world' || state.arriving || state.camera || state.sheet || state.hit ||
              state.reconnecting || (automatic && (state.typing || state.carousel === 'riding'))) return false;
          session.openNotes(place);
          return true;
        },
        onBoardAway: (place) => {
          const state = store.get();
          if (state.sheet === 'notes' && state.notes?.place === place) session.openSheet(null);
        },
        onVisitor:id=>session.selectVisitor(id),
        onShortcut: (kind) => session.shortcut(kind),
        onFollowEnd: () => session.onFollowEnd(),
        onFollowFar: (id) => session.onFollowFar(id),
        onBread:()=>session.openSheet('bread'),
        onBerry:()=>session.openGive(),
        onScreen: () => session.openScreen(),
        onNearby: (nearby) => session.onNearby(nearby),
        onSpots: (counts) => session.onSpots(counts),
        sky: config.sky,
        palaceHours: config.palaceHours,
        onPalaceShut: () => session.toast('palace.shut'),
        onFirework: (distance, kind) => session.onFirework(distance, kind),
        onHit: (down) => store.set({ hit: down }),
        onLanding: (mine, distance) => session.onLanding(mine, distance),
        onDive: (dive) => session.onDive(dive),
        onIncoming: (distance, seconds) => session.onIncoming(distance, seconds),
        quality: store.get().quality,
        onQuality: (tier) => session.onQuality(tier),
        // The GPU took the 3D view away and did not give it back (short of memory): load again, on the lowest tier.
        onContextLost: () => {
          // Once a minute at most: a phone that keeps losing it gets the plain fallback instead of a loop.
          try {
            if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY) || 0) < 60_000) {
              setNoWebGL(true);
              return;
            }
            sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
          } catch {
            setNoWebGL(true);
            return;
          }
          location.reload();
        },
      });
    } catch (error) {
      console.error('[seoul] could not start the 3D view', error);
      setNoWebGL(true);
      return;
    }
    session.attach(engine);
    engine.start();
    if (session.resuming) session.resume();
    else if (config.auto) void session.enter(false);
    return () => {
      session.detach();
      engine.dispose();
    };
  }, []);

  // The page itself must never scroll or zoom: every drag belongs to the world.
  useEffect(() => {
    const block = (event: Event) => event.preventDefault();
    document.addEventListener('gesturestart', block);
    document.addEventListener('dblclick', block);
    return () => {
      document.removeEventListener('gesturestart', block);
      document.removeEventListener('dblclick', block);
    };
  }, []);

  return (
    <div className="app" data-phase={phase} data-lang={lang} data-embed={config.embed ? '1' : undefined} data-arriving={arriving ? '1' : undefined}>
      <div className="stage">
        <canvas ref={canvasRef} className="world" data-testid="world" />
      </div>
      {/* The stage's video, laid over the stage's screen in the square by the engine (under the name tags). */}
      <div ref={screenRef} className="world-screen" data-testid="world-screen" style={{ width: SCREEN_PX.w, height: SCREEN_PX.h }}>
        {phase === 'world' && <StageVideo />}
      </div>
      <div ref={tagsRef} className={phase === 'world' ? 'tags' : 'tags hidden'} />
      {noWebGL && <div className="cover">WebGL is not available in this browser.</div>}
      {phase === 'entry' && <Entry />}
      {/* Walking in, the visitor is already diving out of the sky while the page connects: no loading screen, only a word if it takes long. */}
      {phase === 'connecting' &&
        (arriving ? (
          <p className="arrive-wait" data-testid="arrive-wait">
            {t('connecting')}
          </p>
        ) : (
          <Connecting />
        ))}
      {phase === 'error' && <ErrorScreen />}
      {phase === 'world' && (camera ? <CameraScreen /> : <Hud />)}
      {phase === 'world' && <Shutter />}
      {phase === 'world' && <HitCover />}
      {arriving && <div className="arrive-veil" aria-hidden="true" />}
      {phase === 'world' && <Flash />}
      {phase === 'world' && <NewYear />}
      <Sheets />
      <Toast />
    </div>
  );
}
