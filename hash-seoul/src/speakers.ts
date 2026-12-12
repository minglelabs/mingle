// The list of who is speaking right now, at the side of the screen (as in a
// game's voice chat). Somebody who stops stays a moment, fading, so a short
// pause does not make the list jump.

export type Speaker = { id: number; name: string };

export type SpeakerEntry = Speaker & {
  /** When they started speaking (the list keeps that order: who spoke first is on top). */
  since: number;
  /** When they were last heard. */
  lastAt: number;
  /** Heard right now (false: fading out). */
  speaking: boolean;
};

/** How long somebody stays after they stop, in ms. */
export const SPEAKER_LINGER_MS = 1400;
/** How many lines the list shows. */
export const SPEAKERS_SHOWN = 4;

/** The list after `now` (who is heard at this moment), at time `at`. */
export function nextSpeakers(previous: SpeakerEntry[], now: Speaker[], at: number, lingerMs = SPEAKER_LINGER_MS, max = SPEAKERS_SHOWN): SpeakerEntry[] {
  const heard = new Map(now.map((speaker) => [speaker.id, speaker] as const));
  const entries: SpeakerEntry[] = [];
  for (const entry of previous) {
    const speaker = heard.get(entry.id);
    if (speaker) entries.push({ ...entry, name: speaker.name, lastAt: at, speaking: true });
    else if (at - entry.lastAt < lingerMs) entries.push({ ...entry, speaking: false });
  }
  for (const speaker of now) {
    if (!entries.some((entry) => entry.id === speaker.id)) entries.push({ ...speaker, since: at, lastAt: at, speaking: true });
  }
  // Too many: the faded ones go first, then the ones who started last.
  while (entries.length > max) {
    const faded = entries.findIndex((entry) => !entry.speaking);
    entries.splice(faded >= 0 ? faded : entries.length - 1, 1);
  }
  return entries;
}
