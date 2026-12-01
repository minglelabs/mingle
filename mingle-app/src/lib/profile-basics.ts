/**
 * The profile ("profile basics": nationality, gender, height, birth date,
 * photo, self-introduction) is not asked before the first screen. It is asked
 * the first time the user does something that
 * puts them in front of people they do not know: a follow, a comment, a post,
 * a message from someone's profile, or opening a room with other people in it. `requestProfileBasics()` is awaited at
 * those moments; it resolves true when the profile already has both (or once
 * the user fills them in) and false when the user closes the question, in
 * which case the caller drops the action.
 *
 * The question itself is shown by `ProfileBasicsGate`, mounted once in the
 * root layout. With no gate mounted (a screen outside the app shell) the
 * action is never blocked.
 */
export type ProfileBasicsField =
  | 'nationality' | 'korea-trip-plan' | 'korea-visit' | 'korea-visit-past'
  | 'gender' | 'height' | 'birth-date' | 'profile-photo' | 'bio'

type ProfileBasicsHandler = () => Promise<boolean>

let handler: ProfileBasicsHandler | null = null

export function registerProfileBasicsHandler(next: ProfileBasicsHandler): () => void {
  handler = next
  return () => {
    if (handler === next) handler = null
  }
}

export function requestProfileBasics(): Promise<boolean> {
  return handler ? handler() : Promise.resolve(true)
}

function hasText(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

/**
 * What the profile still lacks, in the order it is asked.
 *
 * Since 2026-12-01 the first run asks only for the languages (a person who
 * came to translate a talk left at the photo and the height), so a new
 * account has no profile at all. A profile that is not set up (no gender, no
 * birth date or no photo) is asked for all of it here: the nationality and
 * the Korea trip (unless this device already answered), gender, height, birth
 * date, the photo, and the self-introduction (men must write one; the screens
 * let anyone else pass it). A profile that has those three is left alone, so
 * an older account is not asked for a nationality or a self-introduction.
 *
 * The Korea trip steps are listed with the nationality and the screens show
 * them only to someone who is not Korean; the height likewise only to a man.
 */
export function resolveMissingProfileBasics(
  profile: {
    gender?: unknown
    birthDate?: unknown
    heightCm?: unknown
    image?: unknown
    imageObjectKey?: unknown
    bio?: unknown
    bioDraft?: unknown
  } | null,
  device: { nationalityAnswered?: boolean } = { nationalityAnswered: true },
): ProfileBasicsField[] {
  if (!profile) return []
  const hasGender = hasText(profile.gender)
  const hasBirthDate = hasText(profile.birthDate)
  const hasPhoto = hasText(profile.image) || hasText(profile.imageObjectKey)
  const setUp = hasGender && hasBirthDate && hasPhoto
  const missing: ProfileBasicsField[] = []
  if (!setUp && device.nationalityAnswered === false) {
    missing.push('nationality', 'korea-trip-plan', 'korea-visit', 'korea-visit-past')
  }
  if (!hasGender) missing.push('gender')
  // Height is asked of men only (owner decision 2026-11-19). With no gender
  // yet the step is listed and the screens skip it unless "male" is picked.
  if (typeof profile.heightCm !== 'number' && (!hasGender || profile.gender === 'male')) missing.push('height')
  if (!hasBirthDate) missing.push('birth-date')
  if (!hasPhoto) missing.push('profile-photo')
  if (!setUp && !hasText(profile.bio) && !hasText(profile.bioDraft) && (!hasGender || profile.gender === 'male')) missing.push('bio')
  return missing
}
