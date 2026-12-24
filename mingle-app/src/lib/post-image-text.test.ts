import { describe, expect, it } from 'vitest'
import { buildPostImageTextEndpoint, parsePostImageUrl } from './post-image-text'

describe('post photo addresses', () => {
  it('reads the post and the photo from the feed addresses, with or without a namespace', () => {
    expect(parsePostImageUrl('/api/posts/p1/image?v=abc')).toEqual({ postId: 'p1', index: 0 })
    expect(parsePostImageUrl('/api/posts/p1/image?index=2')).toEqual({ postId: 'p1', index: 2 })
    expect(parsePostImageUrl('/api/ios/v2.2.0/posts/p1/image')).toEqual({ postId: 'p1', index: 0 })
  })

  it('anything else is not a post photo', () => {
    for (const src of ['', 'blob:https://x/1', '/api/posts/p1/comments/c1/image', '/api/users/u1/image', 'https://x.com/api/posts/p1/image', '/api/posts/p1/image?index=x']) {
      expect(parsePostImageUrl(src)).toBeNull()
    }
  })

  it('asks for at most two languages', () => {
    expect(buildPostImageTextEndpoint('p/1', 3, ['ko', 'ja', 'en'])).toBe('/posts/p%2F1/image-text?index=3&languages=ko,ja')
  })
})
