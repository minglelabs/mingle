import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ReviewItem } from '@/server/operator-review/review'

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/operators/review',
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))

import { PhotoRedoOverlay, ReviewBoard } from './review-board'

const profileItem: ReviewItem = {
  kind: 'profile',
  key: 'k-profile',
  at: '2026-11-22T14:04:00.000Z',
  pinned: false,
  profile: {
    userId: 'u1', name: '민아', handle: 'mina', image: null, bio: '안녕하세요', age: 27, city: 'Seoul', country: 'KR',
    primaryLanguages: ['ko'], interestLanguages: [], personaGender: 'female', profileState: 'pending', profileFeedback: null, candidate: null, reference: null,
  },
}

const postItem: ReviewItem = {
  kind: 'post',
  key: 'k-post',
  at: '2026-11-22T14:05:00.000Z',
  fromReference: false,
  reference: null, middlePhoto: null,
  pastStats: null,
  pinned: true,
  author: { userId: 'u1', name: '민아', handle: 'mina', image: null, primaryLanguages: ['ko'], interestLanguages: [], profileState: 'pending' },
  post: {
    id: 'p1', text: '오늘 한강 산책', language: 'ko', topic: null, state: 'review', photoKind: null, photoDescription: null,
    imageObjectKey: null, imageWidth: null, imageHeight: null, extraImages: [], previousPhotos: 0, reviewFeedback: null, error: null,
    photoRequested: false, photoDrawing: false, rewriting: false, photoDrawFailed: false, photoNoReference: false, publishAt: null, scheduledAt: null,
  },
}

function render(items: ReviewItem[]): string {
  return renderToStaticMarkup(createElement(ReviewBoard, { items }))
}

describe('ReviewBoard at phone width', () => {
  it('runs cards edge to edge on a phone and centres them in a column from sm up', () => {
    const html = render([profileItem])
    expect(html).toContain('-mx-4')
    expect(html).toContain('sm:max-w-[440px]')
    expect(html).toContain('max-sm:rounded-none')
  })

  it('keeps "프로필 보기 ›" on its own unbroken line next to 편집 / 맨 앞으로', () => {
    const html = render([profileItem])
    expect(html).toMatch(/<span class="block whitespace-nowrap">프로필 보기 ›<\/span>/)
    expect(html).not.toContain('· 프로필 보기')
    expect(html).toMatch(/class="flex shrink-0 items-center"/)
  })

  it('offers 게시, 삭제, 전체 재제작 and a reorder button on every card', () => {
    const html = render([profileItem, postItem])
    for (const label of ['게시', '삭제', '전체 재제작']) {
      expect(html.split(`>${label}<`).length - 1).toBe(2)
    }
    expect(html).toContain('맨 앞으로')
    expect(html).toContain('고정 해제')
  })

  it('shows when a post will be dated: automatic unless staff set a time', () => {
    expect(render([postItem])).toContain('게시 시각 자동')
    const timed = { ...postItem, post: { ...postItem.post, publishAt: '2026-11-22T06:30:00.000Z' } }
    expect(render([timed])).toContain('게시 시각 11. 22. 오후 03:30')
  })

  it('lets staff pick what a redraw with feedback looks at', () => {
    const redo = { drawing: false, disabled: false, initialOpen: true, onRedo: () => {}, onRedoFromReference: () => {} }
    const post = renderToStaticMarkup(createElement(PhotoRedoOverlay, { ...redo, onRedoFromCurrent: () => {} }))
    for (const label of ['현재 사진', '새 레퍼런스', '레퍼런스 없이']) expect(post).toContain(`>${label}<`)
    expect(post).toMatch(/aria-checked="true"[^>]*>현재 사진</)
    expect(renderToStaticMarkup(createElement(PhotoRedoOverlay, redo))).not.toContain('>현재 사진<')
  })

  it('shows the original and the middle reference next to the photo', () => {
    const drawn = { ...postItem, middlePhoto: 'post-images/u1/before.jpg', reference: { id: 'r', objectKey: 'post-images/reference-library/r.jpg' }, post: { ...postItem.post, imageObjectKey: 'post-images/u1/a.jpg', imageWidth: 960, imageHeight: 1280 } }
    const html = render([drawn])
    expect(html).toContain('레퍼런스 원본 ›')
    expect(html).toContain('>중간 레퍼런스<')
    expect(render([{ ...drawn, reference: null }])).toContain('>중간 레퍼런스<')
  })

  it('offers 이전 사진으로 only once a redraw has replaced a photo', () => {
    const drawn = { ...postItem, post: { ...postItem.post, photoKind: 'self', photoDescription: 'a selfie', imageObjectKey: 'post-images/u1/a.jpg', imageWidth: 960, imageHeight: 1280 } }
    expect(render([drawn])).toContain('레퍼런스로 재제작')
    expect(render([drawn])).not.toContain('이전 사진으로')
    expect(render([{ ...drawn, reference: { id: 'r', objectKey: 'post-images/reference-library/r.jpg' }, post: { ...drawn.post, previousPhotos: 1 } }])).toContain('이전 사진으로')
  })
})
