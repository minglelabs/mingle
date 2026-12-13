import { CAROUSEL } from './map.ts';

export const HORSES = 8;
export const TRACK = 3.35;
export const REACH = CAROUSEL.r + 3.5;
export const horseHeight = (slot: number) => 1.6 + .22 * (slot % 2);
export const spinAngle = (ms: number) => (ms / 1000 * .27) % (2 * Math.PI);

export function ridePose(slot: number, ms: number) {
  const angle = spinAngle(ms) + slot * 2 * Math.PI / HORSES;
  return {
    x: CAROUSEL.x + TRACK * Math.sin(angle),
    z: CAROUSEL.z + TRACK * Math.cos(angle),
    r: angle - Math.PI / 2,
    y: horseHeight(slot) + .48,
    m: 3 as const,
  };
}
