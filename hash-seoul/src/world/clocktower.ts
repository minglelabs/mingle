// A clock tower that tells Seoul's time. The real Gwanghwamun Square has
// none; this one stands at the square's east edge, in view as people arrive:
// a stone shaft, a bronze head with a clock face on each side and a slate
// pyramid roof. Its hands follow Seoul's time (the world's clock, so a
// preview's ?time= moves them too), and at eye level an amber panel spells it
// out ("SEOUL 21:30") for anybody too far to read the hands. The faces glow
// at night.

import * as THREE from 'three';
import { CLOCK_TOWER, heightAt } from '../../shared/map.ts';
import { SEOUL_OFFSET_MS } from '../../shared/seoul.ts';
import { Batch, trs } from './batch.ts';
import type { Animated } from './scenery.ts';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 24);
const PYRAMID = new THREE.ConeGeometry(1, 1, 4);
const BALL = new THREE.SphereGeometry(1, 12, 8);

/** Heights above the ground, in meters. */
const SHAFT_TOP = 6.95;
const HEAD_SIZE = 2.1;
const HEAD_Y = SHAFT_TOP + 0.22 + HEAD_SIZE / 2;
const FACE_RADIUS = 0.78;
const PANEL_Y = 2.45;

export type ClockTower = Animated & { setNight: (night: number) => void };

/** Seoul's hours, minutes and seconds at this moment. */
export function seoulTime(ms: number): { hour: number; minute: number; second: number } {
  const date = new Date(ms + SEOUL_OFFSET_MS);
  return { hour: date.getUTCHours(), minute: date.getUTCMinutes(), second: date.getUTCSeconds() };
}

/** Where each hand points, in turns from twelve o'clock (clockwise). */
export function handTurns(ms: number): { hour: number; minute: number; second: number } {
  const { hour, minute, second } = seoulTime(ms);
  return { hour: ((hour % 12) + minute / 60) / 12, minute: (minute + second / 60) / 60, second: second / 60 };
}

export function createClockTower(now: () => number): ClockTower {
  const group = new THREE.Group();
  group.name = 'clock-tower';
  const { x, z } = CLOCK_TOWER;
  const y0 = heightAt(x, z);
  group.position.set(x, y0, z);

  // The stone and bronze body, in one mesh.
  const body = new Batch();
  const stone = '#e2d9c8';
  const bronze = '#5d4c3b';
  const head = '#3c352e';
  const gold = '#c9a227';
  body.add('flat', BOX, trs(0, 0.225, 0, 0, 0, 0, 2.4, 0.45, 2.4), '#a7a196');
  body.add('flat', BOX, trs(0, 0.6, 0, 0, 0, 0, 1.9, 0.3, 1.9), '#bcb5a8');
  body.add('flat', BOX, trs(0, 0.92, 0, 0, 0, 0, 1.45, 0.34, 1.45), '#8a7a66');
  body.add('flat', BOX, trs(0, (0.75 + SHAFT_TOP) / 2, 0, 0, 0, 0, 1.25, SHAFT_TOP - 0.75, 1.25), stone);
  for (const [cx, cz] of [
    [-0.6, -0.6],
    [0.6, -0.6],
    [-0.6, 0.6],
    [0.6, 0.6],
  ]) {
    body.add('flat', BOX, trs(cx, (0.75 + SHAFT_TOP) / 2, cz, 0, 0, 0, 0.16, SHAFT_TOP - 0.75, 0.16), bronze);
  }
  body.add('flat', BOX, trs(0, SHAFT_TOP + 0.11, 0, 0, 0, 0, 1.7, 0.22, 1.7), bronze);
  body.add('flat', BOX, trs(0, HEAD_Y, 0, 0, 0, 0, HEAD_SIZE, HEAD_SIZE, HEAD_SIZE), head);
  const capY = HEAD_Y + HEAD_SIZE / 2;
  body.add('flat', BOX, trs(0, capY + 0.11, 0, 0, 0, 0, 2.3, 0.22, 2.3), bronze);
  body.add('flat', PYRAMID, trs(0, capY + 0.22 + 0.65, 0, 0, Math.PI / 4, 0, 1.72, 1.3, 1.72), '#33404c');
  body.add('flat', TUBE, trs(0, capY + 1.5 + 0.3, 0, 0, 0, 0, 0.045, 0.6, 0.045), gold);
  body.add('flat', BALL, trs(0, capY + 2.18, 0, 0, 0, 0, 0.13), gold);
  // A gold rim round each face.
  const sides = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  for (const turn of sides) {
    const nx = Math.sin(turn);
    const nz = Math.cos(turn);
    const offset = HEAD_SIZE / 2 + 0.03;
    // The tube's axis along the side's normal: z for the north and south faces, x for east and west.
    const alongZ = Math.abs(nz) > 0.5;
    body.add('flat', TUBE, trs(nx * offset, HEAD_Y, nz * offset, alongZ ? Math.PI / 2 : 0, 0, alongZ ? 0 : Math.PI / 2, FACE_RADIUS + 0.08, 0.06, FACE_RADIUS + 0.08), gold);
  }
  const bodyMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const bodyMesh = new THREE.Mesh(body.geometry('flat'), bodyMaterial);
  bodyMesh.name = 'clock-tower-body';
  group.add(bodyMesh);

  // The faces: cream, glowing at night, with twelve marks and three hands each.
  const faceMaterial = new THREE.MeshLambertMaterial({ color: '#f7f1e1', emissive: '#fff1c4', emissiveIntensity: 0 });
  const faceGeometry = new THREE.CircleGeometry(FACE_RADIUS, 40);
  const marks = new Batch();
  for (let hour = 0; hour < 12; hour++) {
    const angle = (hour / 12) * Math.PI * 2;
    const big = hour % 3 === 0;
    const r = FACE_RADIUS - (big ? 0.12 : 0.09);
    marks.add('flat', BOX, trs(Math.sin(angle) * r, Math.cos(angle) * r, 0.006, 0, 0, -angle, big ? 0.07 : 0.035, big ? 0.17 : 0.1, 0.01), '#2a241d');
  }
  const marksGeometry = marks.geometry('flat');
  const marksMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const handGeometry = (width: number, length: number) => new THREE.BoxGeometry(width, length, 0.015).translate(0, length / 2 - 0.08, 0);
  const handMaterial = new THREE.MeshBasicMaterial({ color: '#211b15' });
  const secondMaterial = new THREE.MeshBasicMaterial({ color: '#c81e1e' });
  const hourGeometry = handGeometry(0.07, 0.46);
  const minuteGeometry = handGeometry(0.05, 0.7);
  const secondGeometry = handGeometry(0.02, 0.74);
  const pinGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12).rotateX(Math.PI / 2);
  const hands: Array<{ hour: THREE.Mesh; minute: THREE.Mesh; second: THREE.Mesh }> = [];
  for (const turn of sides) {
    const face = new THREE.Group();
    const offset = HEAD_SIZE / 2 + 0.065;
    face.position.set(Math.sin(turn) * offset, HEAD_Y, Math.cos(turn) * offset);
    face.rotation.y = turn;
    face.add(new THREE.Mesh(faceGeometry, faceMaterial), new THREE.Mesh(marksGeometry, marksMaterial));
    const hour = new THREE.Mesh(hourGeometry, handMaterial);
    const minute = new THREE.Mesh(minuteGeometry, handMaterial);
    const second = new THREE.Mesh(secondGeometry, secondMaterial);
    hour.name = 'clock-hour';
    minute.name = 'clock-minute';
    second.name = 'clock-second';
    hour.position.z = 0.014;
    minute.position.z = 0.03;
    second.position.z = 0.046;
    const pin = new THREE.Mesh(pinGeometry, secondMaterial);
    pin.position.z = 0.05;
    face.add(hour, minute, second, pin);
    hands.push({ hour, minute, second });
    group.add(face);
  }

  // The amber panel at eye level, on all four sides: "SEOUL 21:30".
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const context = canvas.getContext('2d');
  const panelTexture = new THREE.CanvasTexture(canvas);
  panelTexture.colorSpace = THREE.SRGBColorSpace;
  const panelMaterial = new THREE.MeshBasicMaterial({ map: panelTexture });
  const panelGeometry = new THREE.PlaneGeometry(1.06, 0.33);
  for (const turn of sides) {
    const panel = new THREE.Mesh(panelGeometry, panelMaterial);
    panel.position.set(Math.sin(turn) * 0.628, PANEL_Y, Math.cos(turn) * 0.628);
    panel.rotation.y = turn;
    group.add(panel);
  }
  let shownMinute = -1;
  const paintPanel = (hour: number, minute: number) => {
    if (!context) return;
    context.fillStyle = '#17130f';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#8a6a2a';
    context.lineWidth = 4;
    context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
    context.fillStyle = '#ffb53b';
    context.textBaseline = 'middle';
    context.font = '700 22px system-ui, sans-serif';
    context.textAlign = 'left';
    context.fillText('SEOUL', 16, canvas.height / 2 + 1);
    context.font = '800 46px ui-monospace, Menlo, monospace';
    context.textAlign = 'right';
    context.fillText(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, canvas.width - 14, canvas.height / 2 + 2);
    panelTexture.needsUpdate = true;
  };

  let shownSecond = -1;
  const tick = () => {
    const at = now();
    const second = Math.floor(at / 1000);
    if (second === shownSecond) return;
    shownSecond = second;
    const turns = handTurns(at);
    for (const hand of hands) {
      hand.hour.rotation.z = -turns.hour * Math.PI * 2;
      hand.minute.rotation.z = -turns.minute * Math.PI * 2;
      hand.second.rotation.z = -turns.second * Math.PI * 2;
    }
    const time = seoulTime(at);
    if (time.minute !== shownMinute) {
      shownMinute = time.minute;
      paintPanel(time.hour, time.minute);
    }
  };
  tick();

  return {
    object: group,
    update: () => tick(),
    setNight: (night) => {
      faceMaterial.emissiveIntensity = night * 0.9;
    },
  };
}
