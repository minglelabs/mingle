import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/server/operator-avatars/generate', () => ({ requestAvatarImage: vi.fn() }))
vi.mock('@/server/posts/post-image-storage', () => ({ putPostImage: vi.fn() }))

import { buildPostImagePrompt, isWritingReference, pickPostImageStyle } from './post-image'
import { PHOTO_AXES, PHOTO_LIGHTS } from '@/server/operator-avatars/photo-realism'

describe('library photos used as they are', () => {
  const photo = (summary: string, kind: 'thing' | 'face' = 'thing', style: 'photo' | 'screenshot' = 'photo') => isWritingReference({ kind, summary, attributes: { style } as never })
  it('is a page of writing or study material', () => {
    expect(photo('Overhead photo of a handwritten spiral notebook page lying on a wooden table. Blue ink.')).toBe(true)
    expect(photo('A photo of an open Korean textbook page (page number 242) on a wooden surface.')).toBe(true)
    expect(photo('A close-up of a sheet of white paper across a dark wooden table, shot from above. It holds handwritten hangul.')).toBe(true)
  })
  it('is not a scene that only has a notebook in it, a person or a screenshot', () => {
    expect(photo('Overhead view of a café table in warm wood tones. An open notebook lies on the right.')).toBe(false)
    expect(photo('A tidy study desk set against a cream backdrop. A notebook with handwritten notes.')).toBe(false)
    expect(photo('A woman writes in a notebook.', 'face')).toBe(false)
    expect(photo('A screenshot of a handwritten note.', 'thing', 'screenshot')).toBe(false)
  })
})

describe('post photo prompt', () => {
  it('describes a phone snapshot without people', () => {
    const prompt = buildPostImagePrompt('a bowl of ramen on a counter')
    expect(prompt).toContain('It shows: a bowl of ramen on a counter')
    expect(prompt).toContain('No face and no recognizable person')
    expect(prompt).not.toContain('Taken in')
  })

  it('ties the scene and any writing to the account\'s city', () => {
    expect(buildPostImagePrompt('a street corner', 'Sapporo, Japan')).toContain('Taken in Sapporo, Japan')
  })

  it('keeps a photo of people a photo when it mentions the phone screen', () => {
    const prompt = buildPostImagePrompt('[friends] A front-camera group selfie of the poster and two friends looking down into the phone screen taking the shot', 'Yokohama, Japan')
    expect(prompt).not.toContain('A screenshot saved on a phone')
    expect(prompt).toContain('group selfie')
  })

  it('shares what is on a screen as a screenshot, not a photo of the phone', () => {
    const prompt = buildPostImagePrompt('Screenshot of Korean grammar notes highlighted in yellow', 'Tokyo, Japan')
    expect(prompt).toContain('A screenshot saved on a phone')
    expect(prompt).toContain('not a photo of a phone')
    expect(prompt).not.toContain('casual photo')
  })
})

describe('photos of the poster', () => {
  const person = { look: 'a Japanese woman in her early twenties, short black hair', hasReference: true }

  it('describes the poster and keeps the face of the attached photo', () => {
    const prompt = buildPostImagePrompt('[self] the poster on a rooftop holding her hair', 'Seoul, South Korea', () => 0.5, person)
    expect(prompt).toContain('It shows: the poster on a rooftop holding her hair')
    expect(prompt).toContain('The poster is the person in the attached photo')
    expect(prompt).toContain('completely different photo')
    expect(prompt).not.toContain('The poster: a Japanese woman')
    expect(prompt).toContain('face is visible; a hand')
    expect(prompt).toContain('no school uniforms')
    expect(prompt).not.toContain('No face and no recognizable person')
    expect(prompt).toContain('The focus is on the person')
    expect(prompt).toContain('Skin: smooth and soft, the way a phone renders')
    expect(prompt).toContain('Real landmarks appear only where they really stand')
    expect(prompt).not.toContain('as sharp as the subject')
  })

  it('hides the face when the kind says so, and describes the look when no photo is attached', () => {
    const prompt = buildPostImagePrompt('[self_faceless] outfit from above', null, () => 0.5, { ...person, hasReference: false })
    expect(prompt).toContain('face is not visible')
    expect(prompt).toContain('The poster: a Japanese woman')
    expect(prompt).not.toContain('attached photo')
  })

  it('draws an untagged description as a scene without people', () => {
    expect(buildPostImagePrompt('a bowl of ramen', null, () => 0.5, person)).toContain('No face and no recognizable person')
  })
})

describe('lens for a shot', () => {
  it('picks the phone camera the description implies', async () => {
    const { lensForShot } = await import('@/server/operator-avatars/photo-realism')
    expect(lensForShot('A front-camera selfie at a café window')).toBe('front')
    expect(lensForShot('A mirror selfie in a hair salon')).toBe('main')
    expect(lensForShot('A friend took it standing a few steps away')).toBe('zoom')
    expect(lensForShot('A friend took it across the table at a barbecue place')).toBe('main')
    expect(lensForShot('Haeundae beach in the evening')).toBe('main')
  })
})

describe('off-color background objects', () => {
  it('reads the kind of place from the description', async () => {
    const { sceneKindOf } = await import('@/server/operator-avatars/photo-realism')
    expect(sceneKindOf('sitting on stone steps by the river under cherry blossoms')).toBe('nature')
    expect(sceneKindOf('a window table at a bright Seongsu café')).toBe('eatery')
    expect(sceneKindOf('lying on a bed, phone held above the face')).toBe('home')
    expect(sceneKindOf('walking down a Seongsu-dong street')).toBe('street')
    expect(sceneKindOf('Setting: on a train or subway, consistent with Seoul')).toBe('transit')
  })

  it('bans traffic cones and bins, never adds one, and often adds nothing', async () => {
    const { phonePhotoRealism } = await import('@/server/operator-avatars/photo-realism')
    let none = 0
    for (let seed = 1; seed <= 40; seed += 1) {
      let x = seed
      const random = () => ((x = (x * 9301 + 49297) % 233280) / 233280)
      const block = phonePhotoRealism(random, { people: true, environment: 'outdoor', scene: 'a riverside park under cherry blossoms' })
      expect(block).toContain('No traffic cones and no trash, recycling or rubbish bins')
      expect(block.match(/Somewhere in the background[^.]*\./)?.[0] ?? '').not.toMatch(/cone|bin\b/i)
      if (block.includes('Add no stray objects')) none += 1
    }
    expect(none).toBeGreaterThan(5)
  })
})

describe('anime-style post pictures', () => {
  const anime = { subtype: 'anime_icon', category: 'other' }
  const photo = { subtype: 'front', category: 'face' }

  it('come mostly from accounts with an anime profile picture, rarely from others and never of the poster', () => {
    const share = (spec: unknown, kind: 'scene' | 'self') => {
      let drawn = 0
      for (let index = 0; index < 2000; index += 1) if (pickPostImageStyle(spec, kind, () => (index + 0.5) / 2000) === 'anime') drawn += 1
      return drawn / 2000
    }
    expect(share(anime, 'self')).toBeCloseTo(0.1, 2)
    expect(share(photo, 'scene')).toBeCloseTo(0.05, 2)
    expect(share(photo, 'self')).toBe(0)
  })

  it('draws the poster as the character of the attached anime picture', () => {
    const prompt = buildPostImagePrompt('[self] The poster reading on a bench in a park', 'Osaka, Japan', () => 0.1, { look: 'x', hasReference: true }, 'anime')
    expect(prompt).toContain('anime-style illustration')
    expect(prompt).toContain('the character in the attached drawing')
    expect(prompt).not.toContain('real, unedited snapshot')
  })
})

describe('sun direction rule', () => {
  it('is only told for scenes with a low sun, so it does not pull every photo toward a sunset', () => {
    expect(buildPostImagePrompt('a bowl of ramen on a counter')).not.toMatch(/sunset|setting sun/i)
    expect(buildPostImagePrompt('the sea at sunset from a pier')).toContain('a setting sun only ever appears in a view facing west')
  })
})

describe('time of day', () => {
  const person = { look: 'a young woman', hasReference: true }

  it('gives a photo with no stated time a time and weather, mostly bright daytime', () => {
    expect(buildPostImagePrompt('[self] a selfie at a café table', null, () => 0, person)).toContain('Time and light, like this: a bright café with floor-to-ceiling windows at noon')
    expect(buildPostImagePrompt('[self] a selfie on a bench in a park', null, () => 0, person)).toContain('Time and light, like this: a bright, clear day around noon')
    expect(buildPostImagePrompt('a bowl of ramen on the kitchen table at home', null, () => 0)).toContain('morning sun through an east window')
    expect(buildPostImagePrompt('[self] a selfie at the office desk', null, () => 0, person)).toContain('an open-plan office at noon')
  })

  it('keeps the time the description already gives', () => {
    expect(buildPostImagePrompt('[self] a selfie on a rainy street', null, () => 0, person)).not.toContain('Time and light')
    expect(buildPostImagePrompt('[self] a selfie in the street at night', null, () => 0, person)).not.toContain('Time and light')
  })

  it('has 125 indoor and 40 outdoor light situations, none of them a sunset', () => {
    const indoor = PHOTO_LIGHTS.home.length + PHOTO_LIGHTS.eatery.length + PHOTO_LIGHTS.transit.length + PHOTO_LIGHTS.work.length + PHOTO_LIGHTS.indoor.length
    expect(indoor).toBe(125)
    expect(PHOTO_LIGHTS.outdoor).toHaveLength(40)
    const all = Object.values(PHOTO_LIGHTS).flat()
    expect(new Set(all).size).toBe(all.length)
    for (const line of all) expect(line).not.toMatch(/sunset|dusk|golden hour|twilight/i)
  })

  it('only tells dim-light face rules for dim photos', () => {
    expect(buildPostImagePrompt('[self] a selfie at a café table', null, () => 0, person)).not.toContain('In dim evening or night light')
    expect(buildPostImagePrompt('[self] a selfie in the street at night', null, () => 0, person)).toContain('In dim evening or night light')
  })
})

describe('photo look variation', () => {
  const person = { look: 'a young man', hasReference: true }

  it('picks one option per axis the description leaves open', () => {
    const prompt = buildPostImagePrompt('[self] a friend took it on a bench in a park', null, () => 0, person)
    expect(prompt).toContain("This photo's look: nobody else around, the place quiet; a sparse, minimal place")
    expect(prompt).toContain('framed close, head and shoulders')
    expect(prompt).toContain('shot at eye level')
    expect(prompt).toContain('warm wood and beige tones')
  })

  it('keeps what the description settles, a selfie its framing and a home its quiet', () => {
    const selfie = buildPostImagePrompt('[self] a front-camera selfie in a crowded street', null, () => 0, person)
    expect(selfie).not.toContain('framed close')
    expect(selfie).not.toContain('shot at eye level')
    expect(selfie).not.toContain('nobody else around')
    expect(buildPostImagePrompt('[self] a friend took it on the sofa at home', null, () => 0, person)).not.toContain('nobody else around')
    expect(buildPostImagePrompt('a bowl of ramen on a counter', null, () => 0)).toContain('a close-up, the subject filling most of the frame')
  })

  it('never names a sunset, a glow or a rim light', () => {
    for (const line of Object.values(PHOTO_AXES).flatMap((axis) => axis.options)) expect(line).not.toMatch(/sunset|dusk|golden hour|glow|rim light/i)
  })
})

describe('studiesOwnLanguage', () => {
  it('flags a study photo of the language the persona grew up with', async () => {
    const { studiesOwnLanguage } = await import('./post-image')
    const essay = 'A photo of a handwritten Korean essay on white paper inside a spiral-bound notebook.'
    expect(studiesOwnLanguage(essay, 'KR')).toBe(true)
    expect(studiesOwnLanguage(essay, 'JP')).toBe(false)
    expect(studiesOwnLanguage('A street sign in Korean at a crossing.', 'KR')).toBe(false)
    expect(studiesOwnLanguage(essay, null)).toBe(false)
  })
})
