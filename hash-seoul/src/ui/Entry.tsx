// The first screen: who you are (nickname, language, avatar), then in. The
// square is already live behind it.

import { useEffect, useState } from 'react';
import { LANGUAGES, NAME_MAX } from '../../shared/protocol.ts';
import { PARENT_APP_NAME, SERVICE_NAME, config } from '../config.ts';
import { t } from '../i18n/copy.ts';
import { fetchInstances } from '../net/client.ts';
import { session, store } from '../session.ts';
import { useStore } from '../store.ts';
import { LookPicker } from './LookPicker.tsx';
import { MicIcon } from './icons.tsx';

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
  // A HashChat member arrives with a ticket: their name is their account's.
  const member = !!config.ticket;
  const inside = usePeopleInside();

  return (
    <div className="entry">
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
        </div>
      </div>
      <form
        className="entry-card"
        onSubmit={(event) => {
          event.preventDefault();
          void session.enter(true);
        }}
      >
        <p className="entry-sub">{t('entry.sub')}</p>
        <LookPicker look={profile.look} onChange={(look) => session.setProfile({ look })} />
        <div className="entry-fields">
          <label className="field">
            <span>{t('entry.name')}</span>
            {member ? (
              <div className="field-static">{t('entry.member', { app: PARENT_APP_NAME })}</div>
            ) : (
              <input
                name="nickname"
                value={profile.name}
                maxLength={NAME_MAX}
                placeholder={t('entry.namePlaceholder')}
                autoComplete="nickname"
                autoCapitalize="off"
                enterKeyHint="go"
                onChange={(event) => session.setProfile({ name: event.target.value })}
              />
            )}
          </label>
          <label className="field">
            <span>{t('entry.lang')}</span>
            <select name="language" value={profile.lang} onChange={(event) => session.setProfile({ lang: event.target.value })}>
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.label}
                </option>
              ))}
            </select>
          </label>
        </div>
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
