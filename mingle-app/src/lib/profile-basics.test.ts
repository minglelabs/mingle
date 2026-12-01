import { describe, expect, it } from 'vitest'
import {
  registerProfileBasicsHandler,
  requestProfileBasics,
  resolveMissingProfileBasics,
} from '@/lib/profile-basics'

describe('resolveMissingProfileBasics', () => {
  const photo = { image: 'https://cdn.example/p.jpg' }

  it('asks a new account (short first run) for the whole profile', () => {
    expect(resolveMissingProfileBasics({ gender: null, birthDate: null }, { nationalityAnswered: false })).toEqual([
      'nationality', 'korea-trip-plan', 'korea-visit', 'korea-visit-past',
      'gender', 'height', 'birth-date', 'profile-photo', 'bio',
    ])
  })

  it('does not ask the nationality again on a device that already answered', () => {
    expect(resolveMissingProfileBasics({}, { nationalityAnswered: true })).toEqual(['gender', 'height', 'birth-date', 'profile-photo', 'bio'])
    expect(resolveMissingProfileBasics({})).toEqual(['gender', 'height', 'birth-date', 'profile-photo', 'bio'])
  })

  it('asks only for what is missing', () => {
    expect(resolveMissingProfileBasics({ ...photo, gender: 'female', birthDate: null })).toEqual(['birth-date'])
    expect(resolveMissingProfileBasics({ ...photo, gender: null, birthDate: '2000-01-01', bio: 'hi there' })).toEqual(['gender', 'height'])
    // A man with no photo and no self-introduction: both, a woman: the photo alone.
    expect(resolveMissingProfileBasics({ gender: 'male', birthDate: '2000-01-01', heightCm: 175 })).toEqual(['profile-photo', 'bio'])
    expect(resolveMissingProfileBasics({ gender: 'female', birthDate: '2000-01-01' })).toEqual(['profile-photo'])
    expect(resolveMissingProfileBasics({ gender: 'male', birthDate: '2000-01-01', heightCm: 175, bioDraft: 'waiting for review' })).toEqual(['profile-photo'])
  })

  it('leaves a profile with gender, birth date and photo alone (no nationality, no self-introduction asked of older accounts)', () => {
    expect(resolveMissingProfileBasics({ ...photo, gender: 'male', birthDate: '1999-05-05', heightCm: 180 }, { nationalityAnswered: false })).toEqual([])
    expect(resolveMissingProfileBasics({ imageObjectKey: 'profiles/a.jpg', gender: 'female', birthDate: '1999-05-05' }, { nationalityAnswered: false })).toEqual([])
    expect(resolveMissingProfileBasics({ ...photo, gender: 'male', birthDate: '1999-05-05' })).toEqual(['height'])
  })

  it('asks nothing when the profile could not be read', () => {
    expect(resolveMissingProfileBasics(null)).toEqual([])
  })
})

describe('requestProfileBasics', () => {
  it('never blocks an action when no gate is mounted', async () => {
    await expect(requestProfileBasics()).resolves.toBe(true)
  })

  it('asks the mounted gate, and stops asking once it unmounts', async () => {
    const unregister = registerProfileBasicsHandler(async () => false)
    await expect(requestProfileBasics()).resolves.toBe(false)
    unregister()
    await expect(requestProfileBasics()).resolves.toBe(true)
  })
})
