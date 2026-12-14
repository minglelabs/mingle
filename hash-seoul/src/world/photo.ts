// A picture of the world, taken on the visitor's own screen: the 3D view is drawn once more for it, the
// names are written over the heads, and a strip under it says where and when. Nothing is uploaded: when
// several people are in a picture, each page draws its own copy from the photographer's view.

import qrcode from 'qrcode-generator';
import { seoulClock } from '../../shared/seoul.ts';
import type { Tier } from './quality.ts';

/** A picture is upright, 3:4 (width / height), or on its side, 4:3 (`wide`). */
export const PHOTO_ASPECT = 3 / 4;
export const photoAspect = (wide = false): number => (wide ? 1 / PHOTO_ASPECT : PHOTO_ASPECT);
/** How wide the saved picture is at most, in pixels. */
export const PHOTO_WIDTH = 1080;

export type Frame = { x: number; y: number; width: number; height: number };

/** The picture's frame on a view of this size: the biggest upright 3:4 that fits, in its middle. */
export function photoFrame(width: number, height: number, wide = false): Frame {
  const aspect = photoAspect(wide);
  const frameWidth = Math.min(width, height * aspect);
  const frameHeight = frameWidth / aspect;
  return { x: (width - frameWidth) / 2, y: (height - frameHeight) / 2, width: frameWidth, height: frameHeight };
}

/**
 * The upright angle (degrees) of a strip across the middle of a view: `share` of the view's height, when
 * the whole height spans `fov`. More than 1 goes the other way: the view whose middle strip spans `fov`.
 */
export function partFov(fov: number, share: number): number {
  return (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * share) * 180) / Math.PI;
}

/**
 * How sharp the 3D view is drawn for the one frame of a picture: enough for PHOTO_WIDTH across the frame,
 * never less than it is drawn now, and not beyond what a phone's memory takes (less on the lowest tier).
 */
export function photoPixelRatio(frameWidth: number, current: number, tier: Tier): number {
  const wanted = PHOTO_WIDTH / Math.max(1, frameWidth);
  return Math.max(current, Math.min(tier === 'low' ? 2 : 3, wanted));
}

/** A name over a head: where in the frame (0..1 from its top left), and how far from the camera. */
export type PhotoTag = { name: string; x: number; y: number; distance: number };

/** "2026.12.13 · Seoul 16:50" */
export function photoLine(at: number, city: string): string {
  const clock = seoulClock(at);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${clock.year}.${two(clock.month)}.${two(clock.day)} · ${city} ${two(clock.hour)}:${two(clock.minute)}`;
}

/** "hash-seoul-20261213-165012.jpg" (the visitor's own clock: it names their file). */
export function photoFileName(at: number): string {
  const date = new Date(at);
  const two = (value: number) => String(value).padStart(2, '0');
  return `hash-seoul-${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}.jpg`;
}

const SANS = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif';

function pill(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void {
  const radius = height / 2;
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

/**
 * The finished picture: the frame as drawn, the names over the heads (the far ones smaller, as on the
 * screen), and a paper strip under it: a line that invites whoever gets the picture, the title with the day
 * and Seoul's time, and the way in, written out and as a QR code (`link`: the square's address).
 */
export function composePhoto(picture: HTMLCanvasElement, tags: PhotoTag[], caption: { title: string; line: string; invite: string; link: string }): HTMLCanvasElement {
  const width = picture.width;
  const height = picture.height;
  const strip = Math.round(width * 0.2);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height + strip;
  const context = canvas.getContext('2d')!;
  context.drawImage(picture, 0, 0);

  // Far ones first, so a near name lies over a far one.
  context.textBaseline = 'middle';
  context.textAlign = 'center';
  for (const tag of [...tags].sort((a, b) => b.distance - a.distance)) {
    const scale = Math.max(0.62, Math.min(1, 13 / Math.max(1, tag.distance)));
    const size = width * 0.031 * scale;
    context.font = `700 ${size}px ${SANS}`;
    const text = tag.name;
    const boxWidth = context.measureText(text).width + size * 1.3;
    const boxHeight = size * 1.75;
    const x = Math.max(boxWidth / 2 + 6, Math.min(width - boxWidth / 2 - 6, tag.x * width));
    const y = Math.max(boxHeight / 2 + 6, Math.min(height - boxHeight / 2 - 6, tag.y * height - boxHeight * 0.6));
    pill(context, x - boxWidth / 2, y - boxHeight / 2, boxWidth, boxHeight);
    context.fillStyle = 'rgba(17, 24, 39, 0.86)';
    context.fill();
    context.fillStyle = '#ffffff';
    context.fillText(text, x, y + size * 0.04);
  }

  context.fillStyle = '#fffdf7';
  context.fillRect(0, height, width, strip);
  context.textAlign = 'left';
  const left = width * 0.045;
  // The QR code on the right, with a quiet edge of paper round it.
  const code = qrcode(0, 'M');
  code.addData(caption.link);
  code.make();
  const count = code.getModuleCount();
  const side = strip * 0.74;
  const cell = side / count;
  const qrX = width - left - side;
  const qrY = height + (strip - side) / 2;
  context.fillStyle = '#111827';
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) context.fillRect(qrX + column * cell, qrY + row * cell, cell + 0.5, cell + 0.5);
    }
  }
  const room = qrX - left * 2;
  // A line too long for the room gets smaller letters, never letters pressed together (the owner: "좌우로 찌부된 서체").
  const write = (text: string, weight: number, size: number, y: number, color: string) => {
    context.fillStyle = color;
    let px = size;
    context.font = `${weight} ${px}px ${SANS}`;
    const wide = context.measureText(text).width;
    if (wide > room) {
      px = Math.max(size * 0.55, (size * room) / wide);
      context.font = `${weight} ${px}px ${SANS}`;
    }
    context.fillText(text, left, y);
  };
  write(caption.invite, 800, strip * 0.215, height + strip * 0.3, '#1f2937');
  write(`${caption.title} · ${caption.line}`, 500, strip * 0.125, height + strip * 0.56, '#6b7280');
  write(caption.link.replace(/^https?:\/\//, '').replace(/\/$/, ''), 700, strip * 0.135, height + strip * 0.78, '#b45309');
  return canvas;
}
