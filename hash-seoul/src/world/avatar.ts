// The people in the world: round little hamsters in hanbok. Each avatar is
// six small meshes (body, head, two arms, two feet) that share one material,
// so fifty of them stay cheap on a phone.

import * as THREE from 'three';
import type { AvatarLook, Emote, MoveState } from '../../shared/protocol.ts';
import { Batch, trs } from './batch.ts';

export const FUR_COLORS = ['#f2b25a', '#f6e2bf', '#fbf7f0', '#b9b4af', '#a8724d', '#514842'];
const BELLY_COLORS = ['#fff4de', '#fffaf0', '#ffffff', '#ecebea', '#ecd6c0', '#8d837b'];
export const TOP_COLORS = ['#fdfbf5', '#f7b6c8', '#f8d568', '#9cc8ee', '#9fdcc0', '#d9483b', '#34406b', '#8d6cc0'];
export const BOTTOM_COLORS = ['#d9483b', '#2f3f73', '#f29ab4', '#3f9b8a', '#7b5bb0', '#8c9099', '#f2c14e', '#2b2b33'];
export const HAT_COUNT = 6;
export const SANTA_HAT = 5;
const SANTA_RED = '#d42a2a';
const SANTA_FUR = '#fbf8f2';

/** The color somebody is known by from afar: their jacket (Santa's red in the suit). */
export function lookColor(look: AvatarLook): string {
  return look.suit === 1 ? SANTA_RED : (TOP_COLORS[look.top] ?? TOP_COLORS[0]);
}

const SPHERE = new THREE.SphereGeometry(1, 16, 12);
const SKIRT = new THREE.CylinderGeometry(0.3, 0.5, 1, 16, 1, false);
const JACKET = new THREE.CylinderGeometry(0.27, 0.36, 1, 16, 1, false);
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false);
const CROWN = new THREE.CylinderGeometry(0.82, 1, 1, 16, 1, false);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CONE = new THREE.ConeGeometry(1, 1, 12);

const MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });
/**
 * The hamsters never sink into the dark: whatever light the hour gives them, they get at least this much of
 * their own colors back. At night (0 by day, 1 at night, set by the engine with the sky) the floor is higher,
 * so they stay friendly and readable under the lamps (the owner: "밤엔 너무 어둡기만 하잖아").
 */
export const AVATAR_NIGHT = { value: 0 };
MATERIAL.onBeforeCompile=shader=>{
  shader.uniforms.avatarNight=AVATAR_NIGHT;
  shader.fragmentShader='uniform float avatarNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
    'outgoingLight += diffuseColor.rgb * max(vec3(0.),mix(vec3(.34,.31,.29),vec3(.66,.62,.62),avatarNight)-reflectedLight.indirectDiffuse*1.3-reflectedLight.directDiffuse*.6);\n#include <opaque_fragment>');
};
const INK = '#2a2326';
const BLUSH = '#f7a8a0';

function contrast(top: number): string {
  // The coat string (goreum) is tied in a color that stands out from the jacket.
  return ['#d9483b', '#8d2f4f', '#d9483b', '#34406b', '#c4455a', '#f8d568', '#f2c14e', '#fdfbf5'][top] ?? '#d9483b';
}

function bodyGeometry(look: AvatarLook): THREE.BufferGeometry {
  const batch = new Batch();
  const fur = FUR_COLORS[look.fur] ?? FUR_COLORS[0];
  const top = TOP_COLORS[look.top] ?? TOP_COLORS[0];
  const bottom = BOTTOM_COLORS[look.bottom] ?? BOTTOM_COLORS[0];
  if (look.suit === 1) {
    // Santa's suit: a red coat to the knees with white fur at the hem and down the front, a black belt.
    batch.add('flat', SKIRT, trs(0, 0.36, 0, 0, 0, 0, 1, 0.52, 0.94), SANTA_RED);
    batch.add('flat', TUBE, trs(0, 0.13, 0, 0, 0, 0, 0.51, 0.07, 0.48), SANTA_FUR);
    batch.add('flat', JACKET, trs(0, 0.75, 0, 0, 0, 0, 1.06, 0.32, 0.98), SANTA_RED);
    batch.add('flat', TUBE, trs(0, 0.6, 0, 0, 0, 0, 0.34, 0.07, 0.315), '#26232b');
    batch.add('flat', BOX, trs(0, 0.6, -0.33, 0, 0, 0, 0.12, 0.09, 0.03), '#f2c14e');
    batch.add('flat', BOX, trs(0, 0.42, -0.42, -0.2, 0, 0, 0.09, 0.5, 0.04), SANTA_FUR);
    batch.add('flat', SPHERE, trs(0, 0.9, 0, 0, 0, 0, 0.29, 0.11, 0.27), SANTA_FUR);
    batch.add('flat', SPHERE, trs(0, 0.3, 0.46, 0, 0, 0, 0.09, 0.09, 0.09), fur);
    return batch.geometry('flat');
  }
  // Skirt (or wide trousers: the same bell, they read alike at this size).
  batch.add('flat', SKIRT, trs(0, 0.36, 0, 0, 0, 0, 1, 0.52, 0.94), bottom);
  batch.add('flat', TUBE, trs(0, 0.115, 0, 0, 0, 0, 0.505, 0.03, 0.475), '#ffffff');
  // Jacket with its white collar and the tied string.
  batch.add('flat', JACKET, trs(0, 0.75, 0, 0, 0, 0, 1.06, 0.32, 0.98), top);
  batch.add('flat', BOX, trs(-0.085, 0.82, -0.3, 0, 0, 0.62, 0.05, 0.3, 0.05), '#ffffff');
  batch.add('flat', BOX, trs(0.085, 0.82, -0.3, 0, 0, -0.62, 0.05, 0.3, 0.05), '#ffffff');
  batch.add('flat', BOX, trs(0.07, 0.66, -0.345, 0, 0, 0.1, 0.07, 0.3, 0.03), contrast(look.top));
  batch.add('flat', SPHERE, trs(0.03, 0.78, -0.33, 0, 0, 0, 0.05, 0.05, 0.04), contrast(look.top));
  // Neck fur and a stub of a tail.
  batch.add('flat', SPHERE, trs(0, 0.9, 0, 0, 0, 0, 0.27, 0.1, 0.25), fur);
  batch.add('flat', SPHERE, trs(0, 0.3, 0.46, 0, 0, 0, 0.09, 0.09, 0.09), fur);
  return batch.geometry('flat');
}

/** The head, with the neck at the origin so it can nod. */
function headGeometry(look: AvatarLook): THREE.BufferGeometry {
  const batch = new Batch();
  const fur = FUR_COLORS[look.fur] ?? FUR_COLORS[0];
  const belly = BELLY_COLORS[look.fur] ?? BELLY_COLORS[0];
  batch.add('flat', SPHERE, trs(0, 0.36, 0, 0, 0, 0, 0.46, 0.4, 0.42), fur);
  // Ears, pink inside.
  for (const side of [-1, 1]) {
    batch.add('flat', SPHERE, trs(side * 0.29, 0.7, 0.02, 0, 0, side * -0.3, 0.14, 0.15, 0.07), fur);
    batch.add('flat', SPHERE, trs(side * 0.29, 0.7, -0.02, 0, 0, side * -0.3, 0.085, 0.095, 0.05), BLUSH);
    // Cheek pouches and blush.
    batch.add('flat', SPHERE, trs(side * 0.2, 0.25, -0.24, 0, 0, 0, 0.2, 0.17, 0.2), belly);
    batch.add('flat', SPHERE, trs(side * 0.31, 0.26, -0.3, 0, 0, 0, 0.07, 0.05, 0.05), BLUSH);
    // Eyes with a glint.
    batch.add('flat', SPHERE, trs(side * 0.17, 0.42, -0.375, 0, 0, 0, 0.055, 0.07, 0.04), INK);
    batch.add('flat', SPHERE, trs(side * 0.155, 0.445, -0.405, 0, 0, 0, 0.018, 0.02, 0.015), '#ffffff');
  }
  batch.add('flat', SPHERE, trs(0, 0.27, -0.36, 0, 0, 0, 0.13, 0.1, 0.12), belly);
  batch.add('flat', SPHERE, trs(0, 0.315, -0.47, 0, 0, 0, 0.035, 0.026, 0.025), '#e58a8f');
  batch.add('flat', BOX, trs(0, 0.25, -0.475, 0, 0, 0, 0.012, 0.06, 0.012), INK);

  switch (look.hat) {
    case 1: // gat: the wide black horsehair hat
      batch.add('flat', TUBE, trs(0, 0.72, 0, 0, 0, 0, 0.6, 0.02, 0.6), '#26232b');
      batch.add('flat', CROWN, trs(0, 0.86, 0, 0, 0, 0, 0.24, 0.28, 0.24), '#26232b');
      batch.add('flat', TUBE, trs(0, 0.745, 0, 0, 0, 0, 0.245, 0.03, 0.245), '#5a4a3a');
      break;
    case 2: // jokduri: the small bridal coronet
      batch.add('flat', CROWN, trs(0, 0.82, -0.06, 0, 0, 0, 0.15, 0.16, 0.15), '#26232b');
      batch.add('flat', TUBE, trs(0, 0.75, -0.06, 0, 0, 0, 0.16, 0.035, 0.16), '#f2c14e');
      batch.add('flat', SPHERE, trs(0, 0.93, -0.06, 0, 0, 0, 0.05, 0.05, 0.05), '#d9483b');
      batch.add('flat', SPHERE, trs(0, 0.83, -0.2, 0, 0, 0, 0.03, 0.03, 0.03), '#3f9b8a');
      break;
    case 3: // daenggi: a red ribbon down the back
      batch.add('flat', SPHERE, trs(0, 0.5, 0.4, 0, 0, 0, 0.09, 0.07, 0.06), '#d9483b');
      batch.add('flat', BOX, trs(-0.04, 0.2, 0.42, 0.12, 0, 0.06, 0.09, 0.56, 0.025), '#d9483b');
      batch.add('flat', BOX, trs(0.05, 0.24, 0.43, 0.12, 0, -0.08, 0.08, 0.46, 0.025), '#c23a31');
      batch.add('flat', BOX, trs(-0.04, -0.06, 0.455, 0.12, 0, 0.06, 0.092, 0.04, 0.028), '#f2c14e');
      break;
    case 5: // Santa's cap: a red cone flopping to one side, a white band and a pompom
      batch.add('flat', TUBE, trs(0, 0.7, 0, 0, 0, 0, 0.43, 0.09, 0.4), SANTA_FUR);
      batch.add('flat', CROWN, trs(0.02, 0.86, 0.02, 0.15, 0, -0.25, 0.37, 0.26, 0.35), SANTA_RED);
      batch.add('flat', CONE, trs(0.14, 1.06, 0.06, 0.2, 0, -0.75, 0.2, 0.36, 0.2), SANTA_RED);
      batch.add('flat', SPHERE, trs(0.34, 1.04, 0.1, 0, 0, 0, 0.075, 0.075, 0.075), SANTA_FUR);
      break;
    case 4: // the king's cap, two wings standing at the back
      batch.add('flat', SPHERE, trs(0, 0.66, 0, 0, 0, 0, 0.34, 0.2, 0.32), '#3a2a52');
      batch.add('flat', SPHERE, trs(0, 0.76, 0.1, 0, 0, 0, 0.26, 0.2, 0.2), '#3a2a52');
      for (const side of [-1, 1]) batch.add('flat', SPHERE, trs(side * 0.13, 0.98, 0.2, 0, 0, side * 0.12, 0.085, 0.17, 0.03), '#4a3668');
      batch.add('flat', TUBE, trs(0, 0.62, 0, 0, 0, 0, 0.345, 0.03, 0.325), '#f2c14e');
      break;
    default:
      break;
  }
  return batch.geometry('flat');
}

/** An arm hanging from the shoulder (at the origin): sleeve and paw. */
function armGeometry(look: AvatarLook, side: number): THREE.BufferGeometry {
  const batch = new Batch();
  const fur = FUR_COLORS[look.fur] ?? FUR_COLORS[0];
  const top = look.suit === 1 ? SANTA_RED : (TOP_COLORS[look.top] ?? TOP_COLORS[0]);
  batch.add('flat', SPHERE, trs(side * 0.03, -0.12, 0, 0, 0, side * 0.25, 0.1, 0.19, 0.12), top);
  if (look.suit === 1) batch.add('flat', SPHERE, trs(side * 0.06, -0.24, -0.005, 0, 0, side * 0.25, 0.085, 0.04, 0.095), SANTA_FUR);
  batch.add('flat', SPHERE, trs(side * 0.07, -0.29, -0.01, 0, 0, 0, 0.065, 0.065, 0.065), fur);
  return batch.geometry('flat');
}

function footGeometry(): THREE.BufferGeometry {
  const batch = new Batch();
  // White padded socks (beoseon) with an upturned toe.
  batch.add('flat', SPHERE, trs(0, 0.07, -0.03, 0, 0, 0, 0.1, 0.07, 0.15), '#ffffff');
  batch.add('flat', SPHERE, trs(0, 0.1, -0.16, 0, 0, 0, 0.04, 0.04, 0.05), '#ffffff');
  return batch.geometry('flat');
}

const FOOT = footGeometry();

type EmotePlay = { kind: Emote; t: number };

export class Avatar {
  readonly root = new THREE.Group();
  private readonly lean = new THREE.Group();
  private body: THREE.Mesh;
  private head: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private readonly footL: THREE.Mesh;
  private readonly footR: THREE.Mesh;
  private phase = Math.random() * 6;
  private stride = 0;
  private emote: EmotePlay | null = null;
  private clock = Math.random() * 10;
  /** 0 standing, 1 sitting on the ground with the legs out in front. */
  private sit = 0;
  /** Whether their voice is heard now, and how far into the talking motion they are (0 to 1). */
  private talking = false;
  private talk = 0;
  /** Diving through the air head first (a newcomer on the way down), and how far into that pose they are (0 to 1). */
  private flying = false;
  private flight = 0;

  constructor(look: AvatarLook) {
    this.body = new THREE.Mesh(bodyGeometry(look), MATERIAL);
    this.head = new THREE.Mesh(headGeometry(look), MATERIAL);
    this.head.position.set(0, 0.9, 0);
    this.armL = new THREE.Mesh(armGeometry(look, -1), MATERIAL);
    this.armL.position.set(-0.33, 0.86, 0);
    this.armR = new THREE.Mesh(armGeometry(look, 1), MATERIAL);
    this.armR.position.set(0.33, 0.86, 0);
    this.footL = new THREE.Mesh(FOOT, MATERIAL);
    this.footL.position.set(-0.16, 0, 0);
    this.footR = new THREE.Mesh(FOOT, MATERIAL);
    this.footR.position.set(0.16, 0, 0);
    this.lean.add(this.body, this.head, this.armL, this.armR);
    this.root.add(this.lean, this.footL, this.footR);
  }

  setLook(look: AvatarLook): void {
    for (const mesh of [this.body, this.head, this.armL, this.armR]) mesh.geometry.dispose();
    this.body.geometry = bodyGeometry(look);
    this.head.geometry = headGeometry(look);
    this.armL.geometry = armGeometry(look, -1);
    this.armR.geometry = armGeometry(look, 1);
  }

  play(kind: Emote): void {
    this.emote = { kind, t: 0 };
  }

  /** While their voice is heard: the head nods along, a paw gestures, the body sways a little. */
  setTalking(on: boolean): void {
    this.talking = on;
  }

  /** On the way down out of the sky: both paws stretched out ahead, the head up, everything fluttering in the wind. */
  fly(on: boolean): void {
    this.flying = on;
  }

  /** Advances the walk cycle and any gesture. `move` is 0 idle, 1 walk, 2 run, 3 sitting. */
  update(dtSec: number, move: MoveState): void {
    this.clock += dtSec;
    const target = move === 0 || move === 3 ? 0 : move === 1 ? 1 : 1.5;
    this.sit += ((move === 3 ? 1 : 0) - this.sit) * Math.min(1, dtSec * 9);
    if (this.sit < 0.002) this.sit = 0;
    const sit = this.sit;
    this.stride += (target - this.stride) * Math.min(1, dtSec * 10);
    this.phase += dtSec * (move === 2 ? 15 : 11) * (this.stride > 0.05 ? 1 : 0);
    const swing = Math.sin(this.phase) * this.stride;
    const lift = Math.abs(Math.cos(this.phase)) * this.stride;

    // Feet step, the body bobs and waddles, the arms swing against the feet.
    this.footL.position.z = swing * 0.14;
    this.footL.position.y = Math.max(0, Math.sin(this.phase)) * 0.08 * this.stride;
    this.footR.position.z = -swing * 0.14;
    this.footR.position.y = Math.max(0, -Math.sin(this.phase)) * 0.08 * this.stride;
    const breathe = Math.sin(this.clock * 2.2) * 0.008 * (1 - Math.min(1, this.stride));
    let leanX = -0.07 * this.stride;
    let leanY = lift * 0.045 + breathe;
    let leanZ = swing * 0.07;
    let headX = 0;
    let armLX = swing * 0.8;
    let armRX = -swing * 0.8;
    let armLZ = 0;
    let armRZ = 0;
    let hop = 0;
    let headZ = 0;

    this.talk += ((this.talking ? 1 : 0) - this.talk) * Math.min(1, dtSec * 6);
    if (this.talk < 0.002) this.talk = 0;
    if (this.talk > 0) {
      // Strongest standing still; walking keeps its own swing.
      const k = this.talk * (1 - Math.min(1, this.stride));
      const beat = this.clock * 8.5;
      headX += (0.03 + Math.sin(beat) * 0.07) * k;
      headZ = Math.sin(this.clock * 2.7) * 0.08 * k;
      armRX += (-0.5 + Math.sin(this.clock * 4.7) * 0.25) * k;
      armRZ += 0.28 * k;
      armLX += Math.sin(this.clock * 3.1 + 1) * 0.12 * k;
      leanZ += Math.sin(this.clock * 2.1) * 0.03 * k;
      leanY += Math.abs(Math.sin(beat)) * 0.01 * k;
    }

    this.flight += ((this.flying ? 1 : 0) - this.flight) * Math.min(1, dtSec * 9);
    if (this.flight < 0.002) this.flight = 0;
    const flight = this.flight;
    if (flight > 0) {
      // The body lies along the dive, so "over the head" is ahead.
      armLZ += (-2.7 + Math.sin(this.clock * 23) * 0.08) * flight;
      armRZ += (2.7 - Math.sin(this.clock * 21 + 1) * 0.08) * flight;
      headX += 0.32 * flight;
      leanZ += Math.sin(this.clock * 9) * 0.035 * flight;
    }

    if (this.emote) {
      const emote = this.emote;
      emote.t += dtSec;
      const t = emote.t;
      const ease = (from: number, to: number) => Math.max(0, Math.min(1, (t - from) / (to - from)));
      switch (emote.kind) {
        case 'bow': {
          // Down, hold, up: a proper greeting.
          const down = ease(0, 0.35) * (1 - ease(1.05, 1.45));
          const smooth = down * down * (3 - 2 * down);
          leanX = -0.75 * smooth;
          headX = -0.25 * smooth;
          armLX = -0.5 * smooth;
          armRX = -0.5 * smooth;
          if (t > 1.5) this.emote = null;
          break;
        }
        case 'heart': {
          // Both paws up over the head, a little sway.
          const up = ease(0, 0.25) * (1 - ease(1.3, 1.6));
          armLZ = -2.3 * up;
          armRZ = 2.3 * up;
          leanZ = Math.sin(t * 7) * 0.08 * up;
          hop = Math.abs(Math.sin(t * 7)) * 0.06 * up;
          if (t > 1.65) this.emote = null;
          break;
        }
        case 'laugh': {
          const on = 1 - ease(1.1, 1.4);
          hop = Math.abs(Math.sin(t * 16)) * 0.07 * on;
          headX = (0.22 + Math.sin(t * 16) * 0.08) * on;
          armLX = -0.9 * on;
          armRX = -0.9 * on;
          if (t > 1.45) this.emote = null;
          break;
        }
        case 'cheer': {
          const on = 1 - ease(1.2, 1.5);
          hop = Math.abs(Math.sin(t * 9)) * 0.38 * on;
          armLZ = (-2.6 + Math.sin(t * 18) * 0.3) * on;
          armRZ = (2.6 - Math.sin(t * 18) * 0.3) * on;
          if (t > 1.55) this.emote = null;
          break;
        }
        case 'thumb': {
          // One paw held out in front, with a nod.
          const up = ease(0, 0.2) * (1 - ease(1.2, 1.5));
          armRX = -1.5 * up;
          headX = -Math.max(0, Math.sin(t * 9)) * 0.14 * up;
          hop = Math.abs(Math.sin(t * 9)) * 0.03 * up;
          if (t > 1.55) this.emote = null;
          break;
        }
        case 'cry': {
          // Both paws to the eyes, the head down, the shoulders shaking.
          const on = ease(0, 0.25) * (1 - ease(1.5, 1.8));
          armLX = -2.1 * on;
          armRX = -2.1 * on;
          headX = (-0.3 + Math.sin(t * 14) * 0.05) * on;
          leanX = -0.12 * on;
          leanZ = Math.sin(t * 14) * 0.03 * on;
          if (t > 1.85) this.emote = null;
          break;
        }
      }
    }

    if (sit > 0) {
      // Down on the cushion: the body sinks, leans back a little, and the feet come out in front, toes up.
      leanY -= 0.21 * sit;
      leanX += 0.07 * sit;
      hop *= 1 - 0.7 * sit;
      for (const foot of [this.footL, this.footR]) {
        foot.position.z -= 0.3 * sit;
        foot.position.y += 0.03 * sit;
      }
    }
    this.footL.rotation.x = 0.85 * sit;
    this.footR.rotation.x = 0.85 * sit;
    if (flight > 0) {
      // The feet trail, kicking a little.
      this.footL.position.z += Math.sin(this.clock * 17) * 0.05 * flight;
      this.footR.position.z -= Math.sin(this.clock * 17) * 0.05 * flight;
    }
    this.footL.position.x = -0.16 - 0.03 * sit;
    this.footR.position.x = 0.16 + 0.03 * sit;

    // The bow turns around the hips, not the feet.
    this.lean.position.set(0, leanY + hop, 0);
    this.lean.rotation.set(leanX, 0, leanZ);
    this.head.rotation.x = headX;
    this.head.rotation.z = headZ;
    this.armL.rotation.set(armLX, 0, armLZ);
    this.armR.rotation.set(armRX, 0, armRZ);
    if (hop > 0) {
      this.footL.position.y += hop;
      this.footR.position.y += hop;
    }
  }

  dispose(): void {
    for (const mesh of [this.body, this.head, this.armL, this.armR]) mesh.geometry.dispose();
    this.root.removeFromParent();
  }
}

/** The soft dark discs under everybody's feet, all in one draw call. */
export class BlobShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

  constructor(capacity: number, texture: THREE.Texture) {
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 2;
  }

  set(spots: Array<{ x: number; y: number; z: number; size: number }>): void {
    const count = Math.min(spots.length, this.mesh.instanceMatrix.count);
    for (let index = 0; index < count; index++) {
      const spot = spots[index];
      this.position.set(spot.x, spot.y + 0.03, spot.z);
      this.scale.set(spot.size, spot.size, 1);
      this.matrix.compose(this.position, this.flat, this.scale);
      this.mesh.setMatrixAt(index, this.matrix);
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A standalone render of one avatar (the entry screen's preview) into a small canvas. */
export class AvatarPreview {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  private readonly avatar: Avatar;
  private frame = 0;
  private last = 0;
  private spin = -0.45;

  constructor(canvas: HTMLCanvasElement, look: AvatarLook) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(canvas.clientWidth || 160, canvas.clientHeight || 160, false);
    this.scene.add(new THREE.HemisphereLight('#fff6e6', '#d8b48a', 1.6));
    const sun = new THREE.DirectionalLight('#ffe2bd', 1.5);
    sun.position.set(-2, 3, -3);
    this.scene.add(sun);
    this.avatar = new Avatar(look);
    this.scene.add(this.avatar.root);
    this.camera.position.set(0, 1.25, -4.4);
    this.camera.lookAt(0, 0.82, 0);
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000 || 0);
      this.last = now;
      this.spin += dt * 0.5;
      this.avatar.root.rotation.y = Math.sin(this.spin) * 0.6;
      this.avatar.update(dt, 0);
      this.renderer.render(this.scene, this.camera);
    };
    this.frame = requestAnimationFrame(loop);
  }

  setLook(look: AvatarLook): void {
    this.avatar.setLook(look);
  }

  wave(): void {
    this.avatar.play('cheer');
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.avatar.dispose();
    this.renderer.dispose();
  }
}
