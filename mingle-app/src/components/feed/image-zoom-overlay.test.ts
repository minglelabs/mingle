import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ImageZoomOverlay, { stepForSwipe } from './image-zoom-overlay'

// Staff, 2026-12-03: on a phone a sideways swipe in the full-screen photo steps like ← / →.
describe('full-screen photo: sideways swipe steps', () => {
  it('left swipe is the next photo, right swipe the previous', () => {
    expect(stepForSwipe(-80, 0)).toBe(1)
    expect(stepForSwipe(80, 0)).toBe(-1)
  })

  it('a quick flick counts, a small nudge does not', () => {
    expect(stepForSwipe(-30, -0.6)).toBe(1)
    expect(stepForSwipe(30, 0.1)).toBe(0)
    expect(stepForSwipe(-10, -1)).toBe(0)
  })
})

describe('full-screen photos of one post', () => {
  const render = (images?: string[]) => renderToStaticMarkup(createElement(ImageZoomOverlay, {
    open: true, src: '/b.jpg', images, alt: '', closeLabel: 'Close', reducedMotion: true, onClose: () => {},
  }))

  it('opens on the tapped photo, with its neighbours beside it', () => {
    const html = render(['/a.jpg', '/b.jpg', '/c.jpg'])
    expect(html).toContain('data-photo-index="1"')
    expect(html).toContain('2/3')
    expect(html).toContain('translate3d(calc(-100% + 0px), 0, 0)')
  })

  it('one photo has no gallery', () => {
    expect(render()).not.toContain('post-photo-gallery')
    expect(render(['/b.jpg'])).not.toContain('post-photo-gallery')
  })
})
