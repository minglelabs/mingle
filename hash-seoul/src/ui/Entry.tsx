// The first screen: who you are (nickname, language, avatar), then in. The
// square is already live behind it.

import { useEffect, useState } from 'react';
import { SERVICE_NAME, config } from '../config.ts';
import { t } from '../i18n/copy.ts';
import { fetchInstances } from '../net/client.ts';
import { session, store } from '../session.ts';
import { useStore } from '../store.ts';
import { CountryPicker } from './CountryPicker.tsx';
import { CloseIcon, MicIcon } from './icons.tsx';
import { MeetupLine } from './Meetup.tsx';

/** How many people are inside right now, over every copy of the map. Zero while unknown. */
function usePeopleInside(): number {
  const [people, setPeople] = useState(0);
  useEffect(() => {
    let alive = true;
    const read = () =>
      void fetchInstances().then((instances) => {
        if (alive) setPeople(instances.reduce((sum, instance) => sum + instance.people, 0));
      });
    read();
    const timer = window.setInterval(read, 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);
  return people;
}

export function Entry() {
  const profile = useStore(store, (state) => state.profile);
  const inside = usePeopleInside();

  return (
    <div className="entry">
      {/* Inside the HashChat app there is no browser bar: a way back to the app before walking in (top right, clear of the name). */}
      {config.embed && (
        <button type="button" className="entry-close" aria-label={t('close')} data-testid="entry-close" onClick={() => session.closeEmbed()}>
          <CloseIcon />
        </button>
      )}
      <div className="entry-brand">
        <img src="/hamzzi.png" alt="" width={44} height={44} />
        <div>
          <h1>{SERVICE_NAME}</h1>
          <p>{t('brand.tagline')}</p>
          {/* Only when somebody is there: an empty square is no reason to come in. */}
          {inside > 0 && (
            <p className="entry-live" data-testid="entry-live">
              <span className="live-dot" />
              {t('entry.live', { n: inside })}
            </p>
          )}
          {/* When people meet on purpose: a few visitors a day only find each other if they come at the same time. */}
          <MeetupLine className="entry-meetup" go={false} />
        </div>
      </div>
      <form
        className="entry-card"
        onSubmit={(event) => {
          event.preventDefault();
          void session.enter(true);
        }}
      >
        {/* Only where they are from (chosen already): the name, the language and the clothes wait in the settings, for after the first walk and the first talk (the owner).
            Not from inside the HashChat app: a member came to walk in, and their country is still found for them (and can be changed in the settings). */}
        {!config.embed && (
          <label className="field">
            <span>{t('entry.country')}</span>
            <CountryPicker value={profile.country} lang={profile.lang} onChange={(country) => session.setProfile({ country })} />
          </label>
        )}
        <button type="submit" className="button primary" data-testid="enter-mic">
          <MicIcon size={20} />
          {t('entry.enterMic')}
        </button>
        <button type="button" className="button ghost" data-testid="enter-nomic" onClick={() => void session.enter(false)}>
          {t('entry.enterNoMic')}
        </button>
      </form>
    </div>
  );
}

export function Connecting() {
  return (
    <div className="cover">
      <img className="cover-mascot" src="/hamzzi.png" alt="" width={72} height={72} />
      <p>{t('connecting')}</p>
    </div>
  );
}

export function ErrorScreen() {
  const code = useStore(store, (state) => state.errorCode) ?? 'connect';
  const version = code === 'version';
  return (
    <div className="cover">
      <img className="cover-mascot still" src="/hamzzi.png" alt="" width={72} height={72} />
      <p data-testid="error-text">{t(`error.${code}`)}</p>
      <button type="button" className="button primary narrow" onClick={() => (version ? location.reload() : code === 'full' ? session.openSheet('servers') : session.retry())}>
        {version ? t('error.reload') : code === 'full' ? t('servers.title') : t('error.retry')}
      </button>
    </div>
  );
}
