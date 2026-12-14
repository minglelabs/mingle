import { describe, expect, it } from 'vitest';
import { youtubeId } from './youtube.ts';

describe('a YouTube link', () => {
  it('gives its video, however it was copied', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
      'https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ',
      'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/live/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      '  dQw4w9WgXcQ ',
    ]) expect(youtubeId(link), link).toBe('dQw4w9WgXcQ');
  });

  it('is nothing else', () => {
    for (const link of ['', 'hello', 'https://example.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/short', 'https://www.youtube.com/watch?v=<script>', 'javascript:alert(1)', 42, null]) {
      expect(youtubeId(link), String(link)).toBeNull();
    }
  });
});
