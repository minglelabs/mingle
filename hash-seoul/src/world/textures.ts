// All surfaces are drawn here on small canvases at load: no image files to
// download. Each texture is light (the mesh's vertex color tints it), so one
// "wall" texture serves every wall color.

import * as THREE from 'three';
import { mulberry32 } from '../../shared/map.ts';
import type { MaterialKey } from './batch.ts';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return [element, element.getContext('2d')!];
}

function toTexture(element: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(element);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

function speckle(context: CanvasRenderingContext2D, width: number, height: number, amount: number, seed: number, dark = 0.1, light = 0.08): void {
  const random = mulberry32(seed);
  for (let index = 0; index < amount; index++) {
    const shade = random();
    context.fillStyle = shade < 0.5 ? `rgba(0,0,0,${dark * random()})` : `rgba(255,255,255,${light * random()})`;
    const size = 1 + random() * 2.5;
    context.fillRect(random() * width, random() * height, size, size);
  }
}

/** Roof tiles: round ridges running down the slope (u runs along the eave). */
function roofTexture(): HTMLCanvasElement {
  const [element, context] = canvas(64, 64);
  context.fillStyle = '#c9cdd4';
  context.fillRect(0, 0, 64, 64);
  for (let x = 0; x < 64; x += 16) {
    const gradient = context.createLinearGradient(x, 0, x + 16, 0);
    gradient.addColorStop(0, '#6f747d');
    gradient.addColorStop(0.3, '#e9ecf1');
    gradient.addColorStop(0.55, '#c3c8d0');
    gradient.addColorStop(1, '#5d626b');
    context.fillStyle = gradient;
    context.fillRect(x, 0, 16, 64);
  }
  context.fillStyle = 'rgba(40,44,52,0.28)';
  for (let y = 0; y < 64; y += 16) context.fillRect(0, y, 64, 1.5);
  return element;
}

/** Cut granite in courses: palace walls, terraces, the gate's base. */
function wallTexture(): HTMLCanvasElement {
  const [element, context] = canvas(128, 128);
  const random = mulberry32(7);
  context.fillStyle = '#e6e1d6';
  context.fillRect(0, 0, 128, 128);
  const rows = 4;
  for (let row = 0; row < rows; row++) {
    const y = (row * 128) / rows;
    let x = row % 2 ? -18 : 0;
    while (x < 128) {
      const width = 26 + random() * 22;
      const tone = 218 + Math.floor(random() * 30);
      context.fillStyle = `rgb(${tone},${tone - 4},${tone - 14})`;
      context.fillRect(x + 1, y + 1, width - 2, 128 / rows - 2);
      x += width;
    }
  }
  context.strokeStyle = 'rgba(96,88,76,0.55)';
  context.lineWidth = 1.2;
  for (let row = 0; row <= rows; row++) {
    context.beginPath();
    context.moveTo(0, (row * 128) / rows);
    context.lineTo(128, (row * 128) / rows);
    context.stroke();
  }
  speckle(context, 128, 128, 500, 11);
  return element;
}

/** Big flagstones laid a little unevenly: the throne court and the square. */
function pavingTexture(): HTMLCanvasElement {
  const [element, context] = canvas(256, 256);
  const random = mulberry32(21);
  context.fillStyle = '#b7b1a6';
  context.fillRect(0, 0, 256, 256);
  const size = 64;
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 4; column++) {
      const tone = 214 + Math.floor(random() * 34);
      context.fillStyle = `rgb(${tone},${tone - 3},${tone - 10})`;
      const inset = 1.5 + random() * 1.5;
      context.fillRect(column * size + inset, row * size + inset, size - inset * 2, size - inset * 2);
    }
  }
  speckle(context, 256, 256, 1400, 23, 0.09, 0.07);
  return element;
}

/** Plain stone with a faint grain: plinths, stairs, railings. */
function stoneTexture(): HTMLCanvasElement {
  const [element, context] = canvas(128, 128);
  context.fillStyle = '#ebe7de';
  context.fillRect(0, 0, 128, 128);
  speckle(context, 128, 128, 900, 31, 0.1, 0.09);
  context.strokeStyle = 'rgba(90,84,74,0.35)';
  context.lineWidth = 1;
  context.strokeRect(0.5, 0.5, 127, 127);
  return element;
}

/**
 * A palace door leaf: a paper lattice above, a solid panel below, in a red
 * frame. One tile is one bay between two columns.
 */
function doorTexture(): HTMLCanvasElement {
  const [element, context] = canvas(128, 256);
  context.fillStyle = '#b5553f';
  context.fillRect(0, 0, 128, 256);
  // Frame.
  context.fillStyle = '#7d2f22';
  context.fillRect(0, 0, 128, 10);
  context.fillRect(0, 246, 128, 10);
  context.fillRect(0, 0, 5, 256);
  context.fillRect(123, 0, 5, 256);
  context.fillRect(61, 0, 6, 256);
  // Two leaves, each a lattice over paper.
  for (const left of [10, 72]) {
    context.fillStyle = '#f1e6c8';
    context.fillRect(left, 18, 46, 150);
    context.strokeStyle = '#3f7c6a';
    context.lineWidth = 2;
    for (let x = left; x <= left + 46; x += 9.2) {
      context.beginPath();
      context.moveTo(x, 18);
      context.lineTo(x, 168);
      context.stroke();
    }
    for (let y = 18; y <= 168; y += 12.5) {
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(left + 46, y);
      context.stroke();
    }
    context.strokeStyle = '#7d2f22';
    context.lineWidth = 3;
    context.strokeRect(left, 18, 46, 150);
    // The solid panel under it.
    context.fillStyle = '#9a4030';
    context.fillRect(left, 178, 46, 60);
    context.strokeStyle = '#6d281d';
    context.lineWidth = 2;
    context.strokeRect(left + 4, 183, 38, 50);
  }
  return element;
}

/** The painted band under the eaves: green ground, lotus-like repeats in red, blue, white and gold. */
function dancheongTexture(): HTMLCanvasElement {
  const [element, context] = canvas(128, 64);
  context.fillStyle = '#2f7d68';
  context.fillRect(0, 0, 128, 64);
  context.fillStyle = '#1f5a8c';
  context.fillRect(0, 0, 128, 9);
  context.fillRect(0, 55, 128, 9);
  context.fillStyle = '#f3ead2';
  context.fillRect(0, 9, 128, 2);
  context.fillRect(0, 53, 128, 2);
  for (let x = 16; x < 128; x += 32) {
    context.fillStyle = '#c8402f';
    context.beginPath();
    context.arc(x, 32, 13, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f0c75e';
    context.beginPath();
    context.arc(x, 32, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#2b62a3';
    context.beginPath();
    context.arc(x, 32, 4.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f3ead2';
    context.fillRect(x + 14, 22, 4, 20);
  }
  return element;
}

export type WorldMaterials = Record<MaterialKey, THREE.Material> & {
  water: THREE.MeshBasicMaterial;
  waterTexture: THREE.CanvasTexture;
};

export function createMaterials(anisotropy: number): WorldMaterials {
  const lambert = (map: THREE.Texture | null, extra: THREE.MeshLambertMaterialParameters = {}) =>
    new THREE.MeshLambertMaterial({ vertexColors: true, map: map ?? undefined, ...extra });

  // Water: a soft ripple pattern that drifts (the engine moves its offset).
  const [waterCanvas, waterContext] = canvas(128, 128);
  waterContext.fillStyle = '#5fa7a2';
  waterContext.fillRect(0, 0, 128, 128);
  const random = mulberry32(99);
  for (let index = 0; index < 70; index++) {
    const x = random() * 128;
    const y = random() * 128;
    const length = 10 + random() * 26;
    waterContext.strokeStyle = random() < 0.5 ? 'rgba(255,236,205,0.30)' : 'rgba(34,92,98,0.25)';
    waterContext.lineWidth = 1 + random() * 1.5;
    for (const dx of [-128, 0, 128]) {
      waterContext.beginPath();
      waterContext.moveTo(x + dx, y);
      waterContext.quadraticCurveTo(x + dx + length / 2, y - 2.5, x + dx + length, y);
      waterContext.stroke();
    }
  }
  const waterTexture = toTexture(waterCanvas, anisotropy);

  return {
    flat: lambert(null),
    roof: lambert(toTexture(roofTexture(), anisotropy)),
    stone: lambert(toTexture(stoneTexture(), anisotropy)),
    paving: lambert(toTexture(pavingTexture(), anisotropy)),
    wall: lambert(toTexture(wallTexture(), anisotropy)),
    door: lambert(toTexture(doorTexture(), anisotropy)),
    dancheong: lambert(toTexture(dancheongTexture(), anisotropy)),
    // Lanterns and lit windows: not shaded, so they glow at dusk.
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }),
    water: new THREE.MeshBasicMaterial({ map: waterTexture, transparent: true, opacity: 0.9, color: 0xffffff }),
    waterTexture,
  };
}

/** A soft round dot: lantern glow, petals, the sun. */
export function dotTexture(inner: string, outer: string, size = 64): THREE.CanvasTexture {
  const [element, context] = canvas(size, size);
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Office windows for the towers around the square: some lit, most dark.
 * `glow` is the same grid with only the lit panes, for the material's emissive map.
 */
export function windowTextures(seed: number, lit: number): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const [element, context] = canvas(64, 128);
  const [glowElement, glowContext] = canvas(64, 128);
  const random = mulberry32(seed);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, 64, 128);
  glowContext.fillStyle = '#000000';
  glowContext.fillRect(0, 0, 64, 128);
  for (let row = 0; row < 16; row++) {
    for (let column = 0; column < 8; column++) {
      const on = random() < lit;
      const shade = Math.floor(random() * 30);
      if (on) {
        const warm = `rgb(255,${205 + shade},${140 + shade * 2})`;
        context.fillStyle = warm;
        glowContext.fillStyle = warm;
        glowContext.fillRect(column * 8 + 1.5, row * 8 + 2, 5, 4.5);
      } else {
        context.fillStyle = `rgb(${78 + shade},${94 + shade},${122 + shade})`;
      }
      context.fillRect(column * 8 + 1.5, row * 8 + 2, 5, 4.5);
    }
  }
  return { map: toTexture(element, 4), glow: toTexture(glowElement, 4) };
}
