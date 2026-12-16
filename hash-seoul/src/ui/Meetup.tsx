// The nightly meetup (21:00 Seoul time at the Wishing Ribbon Tree) and the countdowns on Christmas Eve and New Year's Eve: when they are,
// shown on the entry screen and the map sheet, and the last minute of the year counted down over the square.

import { useEffect, useState } from 'react';
import { MEETUP, holidayMoment, meetup, type Meetup } from '../../shared/seoul.ts';
import { t } from '../i18n/copy.ts';
import { session } from '../session.ts';

/** Seoul's moment (the engine's, so `?time=` previews it), read again every `every` ms. */
export function useSeoulNow(every: number): number {
  const read = () => session.engine?.seoulNow() ?? Date.now();
  const [now, setNow] = useState(read);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(read()), every);
    return () => window.clearInterval(timer);
  }, [every]);
  return now;
}

function left(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? t('meetup.hm', { h, m }) : t('meetup.m', { m });
}

/** "Daily meetup · 9 PM Seoul time · in 3h 20m", or that it is on now. */
export function meetupText(at: Meetup, now: number): string {
  if (at.on) return t(at.kind === 'newyear' ? 'meetup.onNewyear' : at.kind === 'xmas' ? 'meetup.onXmas' : 'meetup.on');
  return t(at.kind === 'newyear' ? 'meetup.newyear' : at.kind === 'xmas' ? 'meetup.xmas' : 'meetup.next', { left: left(at.startsAt - now) });
}

/** One line: when people meet; while it is on, a way there (inside the world only). */
export function MeetupLine({ className, go }: { className: string; go: boolean }) {
  const now = useSeoulNow(30_000);
  const at = meetup(now);
  if (at.on && go) {
    return (
      <button type="button" className={`${className} meetup-now`} data-testid="meetup-now" onClick={() => session.goToSpot(MEETUP.spot)}>
        {meetupText(at, now)} <b>{t('meetup.go')}</b>
      </button>
    );
  }
  return (
    <p className={className} data-testid={at.on ? 'meetup-now' : 'meetup-next'}>
      {meetupText(at, now)}
    </p>
  );
}

/** The last minute before the new year or Christmas Day, counted down big over the square, then the greeting. */
export function NewYear() {
  const now = useSeoulNow(250);
  const moment = holidayMoment(now);
  if (!moment) return null;
  return (
    <div className="newyear" data-testid="newyear" aria-live="polite">
      {'left' in moment ? (
        <span className="newyear-count">{moment.left}</span>
      ) : 'year' in moment ? (
        <>
          <span className="newyear-year">{t('newyear.year', { year: moment.year })}</span>
          <span className="newyear-happy">{t('newyear.happy')}</span>
        </>
      ) : (
        <span className="newyear-year">{t('xmas.merry')}</span>
      )}
    </div>
  );
}
