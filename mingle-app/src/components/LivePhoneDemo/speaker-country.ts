/**
 * The 국적 flag on a bubble's avatar (owner, 2026-12-11: every flag on a
 * profile photo is the person's nationality, never a language).
 *
 * History carries each sender's country (`speakerCountry`); a bubble that just
 * arrived live may not. It takes the country the same sender's other bubbles
 * already show, so a person's flag never flickers off on a new message.
 */
type SpeakerCountryFields = { speakerUserId?: string | null; speakerCountry?: string | null }

export function fillSpeakerCountries<T extends SpeakerCountryFields>(utterances: readonly T[]): T[] {
  const known = new Map<string, string>()
  let missing = false
  for (const utterance of utterances) {
    if (!utterance.speakerUserId) continue
    if (utterance.speakerCountry) known.set(utterance.speakerUserId, utterance.speakerCountry)
    else missing = true
  }
  if (!missing || known.size === 0) return utterances as T[]
  let changed = false
  const filled = utterances.map((utterance) => {
    if (!utterance.speakerUserId || utterance.speakerCountry) return utterance
    const country = known.get(utterance.speakerUserId)
    if (!country) return utterance
    changed = true
    return { ...utterance, speakerCountry: country }
  })
  return changed ? filled : (utterances as T[])
}
