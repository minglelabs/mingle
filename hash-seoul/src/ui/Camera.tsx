// Taking a picture together. The camera screen stands in for the walking controls while the visitor
// frames it: the 3D view has turned to their face, the part outside the picture's frame is dimmed, and
// the shutter starts a countdown that everybody near sees. The picture itself is drawn by each page.

import { useEffect, useState } from 'react';
import { t } from '../i18n/copy.ts';
import { session, store } from '../session.ts';
import { useStore } from '../store.ts';
import { CloseIcon } from './icons.tsx';
import { useStatusBottom } from './Sheets.tsx';

/** The seconds left to a moment, counting 3, 2, 1 (0 once it has come). */
function useCountdown(at: number | null): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (at === null) {
      setLeft(0);
      return;
    }
    const update = () => setLeft(Math.max(0, Math.ceil((at - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [at]);
  return left;
}

/** The frame, the shutter, the way out. Drags and pinches go through to the 3D view under it. */
export function CameraScreen() {
  const counting = useStore(store, (state) => !!state.shutter?.mine);
  const last = useStore(store, (state) => state.photo?.url ?? '');
  const wide = useStore(store, (state) => state.cameraWide);
  return (
    <div className={`camera${counting ? ' counting' : ''}${wide ? ' wide' : ''}`} data-testid="camera">
      <div className="camera-frame" data-testid="camera-frame" />
      {!counting && (
        <>
          <button type="button" className="round camera-close" aria-label={t('close')} data-testid="camera-close" onClick={() => session.closeCamera()}>
            <CloseIcon />
          </button>
          <p className="camera-hint">{t('photo.hint')}</p>
          <div className="camera-bar">
            {last ? (
              <button type="button" className="camera-last" aria-label={t('photo.last')} data-testid="camera-last" onClick={() => session.openPhoto()}>
                <img src={last} alt="" />
              </button>
            ) : (
              <span className="camera-side" />
            )}
            <button type="button" className="camera-shutter" aria-label={t('photo.shutter')} data-testid="camera-shutter" onClick={() => session.shoot()}>
              <span />
            </button>
            {/* Upright or on its side. (The other side of the camera needs no button: a drag turns it.) */}
            <button type="button" className="round camera-flip" aria-label={t(wide ? 'photo.tall' : 'photo.wide')} aria-pressed={wide} data-testid="camera-wide" onClick={() => session.toggleCameraWide()}>
              <span className={wide ? 'shape-icon tall' : 'shape-icon'} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A picture is about to be taken. The photographer gets the count big in the middle of their frame;
 * everybody else near gets it in a line at the top, with whose picture it is.
 */
export function Shutter() {
  const shutter = useStore(store, (state) => state.shutter);
  const left = useCountdown(shutter?.at ?? null);
  // Under the chips and cards at the top, however many there are.
  const statusBottom = useStatusBottom(!!shutter && !shutter.mine);
  if (!shutter || left === 0) return null;
  return shutter.mine ? (
    <div className="shutter mine" role="status" data-testid="shutter" data-left={left}>
      <span key={left} className="shutter-count">
        {left}
      </span>
      <span className="shutter-pose">{t('photo.pose')}</span>
    </div>
  ) : (
    <div className="shutter" role="status" data-testid="shutter" data-left={left} style={statusBottom ? { top: `${statusBottom + 8}px` } : undefined}>
      <span aria-hidden="true">📸</span>
      <span className="shutter-text">{t('photo.taking', { name: shutter.name })}</span>
      <span key={left} className="shutter-count">
        {left}
      </span>
    </div>
  );
}

/** The screen goes white for a blink when a picture is taken. */
export function Flash() {
  const flash = useStore(store, (state) => state.flash);
  if (flash === 0) return null;
  return <div key={flash} className="flash" data-testid="flash" aria-hidden="true" />;
}
