import { describe, expect, it } from 'vitest';
import { SCREEN_PX, quadTransform } from './busking.ts';

/** Where a point of the w × h box lands under a CSS matrix3d (column-major, projective). */
function land(transform: string, x: number, y: number): [number, number] {
  const m = transform.slice('matrix3d('.length, -1).split(',').map(Number);
  const w = m[3] * x + m[7] * y + m[15];
  return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
}

describe("the stage's video on the stage's screen", () => {
  const { w, h } = SCREEN_PX;
  const corners: [number, number][] = [[0, 0], [w, 0], [w, h], [0, h]];

  it('puts the corners of the player on the corners of the screen, also seen at a slant', () => {
    for (const points of [
      [10, 20, 330, 20, 330, 200, 10, 200],
      [40, 30, 300, 60, 290, 190, 50, 230],
      [100.5, 80.25, 240, 70, 260, 160, 90, 150],
    ]) {
      const transform = quadTransform(points, w, h);
      expect(transform).toMatch(/^matrix3d\(/);
      corners.forEach(([x, y], i) => {
        const [px, py] = land(transform, x, y);
        expect(px).toBeCloseTo(points[i * 2], 1);
        expect(py).toBeCloseTo(points[i * 2 + 1], 1);
      });
    }
  });

  it('gives up on a screen seen edge-on or from behind', () => {
    expect(quadTransform([10, 10, 10, 10, 10, 10, 10, 10], w, h)).toBe('');
    expect(quadTransform([330, 20, 10, 20, 10, 200, 330, 200], w, h)).toBe('');
  });
});
