// Gyeongbokgung keeps hours here (shared/map.ts, PALACE_HOURS): open 07:00 to
// 19:00 Seoul time, shut through the night, so that on a quiet night whoever
// is about is on the square (the owner). Shut, red doors stand in
// Gwanghwamun's three arches; and a board before the gate, where the
// crosswalk from the square comes in, says the hours and whether it is open.

import * as THREE from 'three';
import { HALL_BY_ID, PALACE_DOOR_Z, PALACE_HOURS, PALACE_HOURS_BOARD } from '../../shared/map.ts';

const two = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
export const PALACE_HOURS_TEXT = `${two(PALACE_HOURS.open)} – ${two(PALACE_HOURS.shut)}`;

function boardTexture(shut: boolean): THREE.CanvasTexture {
  const width = 1024;
  const height = 768;
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d')!;
  context.fillStyle = '#23262d';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#b89a52';
  context.lineWidth = 8;
  context.strokeRect(18, 18, width - 36, height - 36);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const sans = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';
  // Each line at its size, or smaller until it fits the board (never squeezed).
  const line = (text: string, weight: number, size: number, y: number, room = width - 110) => {
    let current = size;
    context.font = `${weight} ${current}px ${sans}`;
    while (context.measureText(text).width > room && current > 24) {
      current -= 4;
      context.font = `${weight} ${current}px ${sans}`;
    }
    context.fillText(text, width / 2, y);
  };
  context.fillStyle = '#e2c172';
  line('경복궁 Gyeongbokgung', 700, 84, 120);
  context.fillStyle = '#ffffff';
  line(PALACE_HOURS_TEXT, 800, 190, 330);
  context.fillStyle = '#cbd5e1';
  line('매일 Every day · 서울 시각 Seoul time', 600, 60, 480);
  context.fillStyle = shut ? '#b91c1c' : '#15803d';
  context.fillRect(60, 560, width - 120, 150);
  context.fillStyle = '#ffffff';
  line(shut ? `닫혔어요 CLOSED · ${two(PALACE_HOURS.open)}에 열어요` : `열려 있어요 OPEN · ${two(PALACE_HOURS.shut)}까지`, 800, 76, 638, width - 180);
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export type PalaceHours = { object: THREE.Group; setShut: (shut: boolean) => void; shut: () => boolean };

export function createPalaceHours(): PalaceHours {
  const object = new THREE.Group();
  object.name = 'palace-hours';

  // The doors, just inside the arches' south face.
  const doors = new THREE.Group();
  doors.name = 'palace-doors';
  const wood = new THREE.MeshBasicMaterial({ color: '#6d1a16' });
  const iron = new THREE.MeshBasicMaterial({ color: '#c9a544' });
  const gate = HALL_BY_ID.gwanghwamun;
  (gate.passages ?? []).forEach(([from, to], index) => {
    const tall = (index === 1 ? 3.6 : 2.9) + (to - from) / 2;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(to - from, tall, 0.3), wood);
    leaf.position.set(gate.x + (from + to) / 2, tall / 2, PALACE_DOOR_Z - 0.5);
    doors.add(leaf);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, tall, 0.34), new THREE.MeshBasicMaterial({ color: '#3b0d0b' }));
    seam.position.copy(leaf.position);
    doors.add(seam);
    // Rows of studs.
    for (let row = 0; row < 5; row++) for (let column = 0; column < 6; column++) {
      const stud = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.06), iron);
      stud.position.set(gate.x + from + ((column + 0.5) * (to - from)) / 6, 0.55 + row * 0.6, PALACE_DOOR_Z - 0.33);
      doors.add(stud);
    }
  });
  doors.visible = false;
  object.add(doors);

  // The board on its two posts, facing the square.
  const board = PALACE_HOURS_BOARD;
  const textures = { open: boardTexture(false), shut: boardTexture(true) };
  const face = new THREE.MeshBasicMaterial({ map: textures.open });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(board.w, board.h), face);
  panel.position.set(board.x, board.y, board.z + 0.07);
  panel.name = 'palace-hours-board';
  const back = new THREE.Mesh(new THREE.BoxGeometry(board.w + 0.16, board.h + 0.16, 0.12), new THREE.MeshBasicMaterial({ color: '#14161b' }));
  back.position.set(board.x, board.y, board.z);
  object.add(back, panel);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, board.y + board.h / 2, 0.14), new THREE.MeshBasicMaterial({ color: '#14161b' }));
    post.position.set(board.x + side * (board.w / 2 - 0.2), (board.y + board.h / 2) / 2, board.z - 0.1);
    object.add(post);
  }

  let state = false;
  return {
    object,
    shut: () => state,
    setShut: (shut) => {
      state = shut;
      doors.visible = shut;
      face.map = shut ? textures.shut : textures.open;
      face.needsUpdate = true;
    },
  };
}
