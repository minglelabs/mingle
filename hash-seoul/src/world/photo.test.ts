import { describe, expect, it } from 'vitest';
import { PHOTO_ASPECT, PHOTO_WIDTH, partFov, photoFileName, photoFrame, photoLine, photoPixelRatio } from './photo.ts';

describe('a picture', () => {
  it('is the biggest upright 3:4 in the middle of the screen, on a phone and on a wide screen', () => {
    expect(photoFrame(375, 812)).toEqual({ x: 0, y: 156, width: 375, height: 500 });
    expect(photoFrame(1440, 900)).toEqual({ x: 382.5, y: 0, width: 675, height: 900 });
    for (const [width, height] of [[320, 568], [375, 812], [820, 1180], [1440, 900]]) {
      const frame = photoFrame(width, height);
      expect(frame.width / frame.height).toBeCloseTo(PHOTO_ASPECT, 6);
      expect(frame.x + frame.width).toBeLessThanOrEqual(width + 1e-6);
      expect(frame.y + frame.height).toBeLessThanOrEqual(height + 1e-6);
    }
  });

  it('shows the same on every screen: the frame keeps its angle whatever the view around it', () => {
    // The photographer's phone: the whole view spans 66 degrees, the frame the middle 500 of 812 px.
    const frameAngle = partFov(66, 500 / 812);
    expect(frameAngle).toBeGreaterThan(40);
    expect(frameAngle).toBeLessThan(48);
    // Back to a whole view: that phone's own, and a wide screen whose frame is its full height.
    expect(partFov(frameAngle, 812 / 500)).toBeCloseTo(66, 6);
    expect(partFov(frameAngle, 900 / 900)).toBeCloseTo(frameAngle, 6);
  });

  it('is drawn sharp enough for 1080 px across, never less sharp than the screen, gentler on a weak phone', () => {
    expect(photoPixelRatio(375, 1.75, 'high')).toBeCloseTo(PHOTO_WIDTH / 375, 6);
    expect(photoPixelRatio(675, 2, 'high')).toBe(2);
    expect(photoPixelRatio(300, 1.35, 'medium')).toBe(3);
    expect(photoPixelRatio(375, 1, 'low')).toBe(2);
  });

  it('says the day and Seoul time under it, and names its file by the visitor own clock', () => {
    expect(photoLine(Date.UTC(2026, 11, 13, 7, 50), '서울')).toBe('2026.12.13 · 서울 16:50');
    expect(photoLine(Date.UTC(2026, 11, 31, 15, 5), 'Seoul')).toBe('2027.01.01 · Seoul 00:05');
    expect(photoFileName(new Date(2026, 11, 13, 16, 50, 7).getTime())).toBe('hash-seoul-20261213-165007.jpg');
  });
});
