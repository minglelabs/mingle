/**
 * The 23 flags of the Lights of Gratitude, drawn on a canvas (all at 3:2, as on a memorial).
 * The order is the stones' order, south to north: the 16 countries that sent combat troops,
 * the 6 that sent medical units, then Korea.
 */
export const GRATITUDE_FLAGS = [
  'us', 'gb', 'ca', 'au', 'nz', 'fr', 'nl', 'be', 'lu', 'gr', 'tr', 'ph', 'th', 'co', 'za', 'et',
  'no', 'se', 'dk', 'it', 'in', 'de',
  'kr',
] as const;
export type FlagCode = (typeof GRATITUDE_FLAGS)[number];

type Context = CanvasRenderingContext2D;

const hstripes = (c: Context, w: number, h: number, colors: string[], weights = colors.map(() => 1)) => {
  const total = weights.reduce((sum, value) => sum + value, 0);
  let y = 0;
  colors.forEach((color, index) => {
    const band = (weights[index] / total) * h;
    c.fillStyle = color;
    c.fillRect(0, Math.floor(y), w, Math.ceil(band) + 1);
    y += band;
  });
};

const vstripes = (c: Context, w: number, h: number, colors: string[]) => {
  colors.forEach((color, index) => {
    c.fillStyle = color;
    c.fillRect(Math.floor((index * w) / colors.length), 0, Math.ceil(w / colors.length) + 1, h);
  });
};

/** A star with `points` points, its first point straight up (turned by `turn` radians). */
const star = (c: Context, x: number, y: number, r: number, color: string, points = 5, inner = 0.382, turn = 0) => {
  c.beginPath();
  for (let index = 0; index < points * 2; index++) {
    const angle = turn - Math.PI / 2 + (index * Math.PI) / points;
    const radius = index % 2 === 0 ? r : r * inner;
    c.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
};

const circle = (c: Context, x: number, y: number, r: number, color: string) => {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
};

/** A Nordic cross: `at` is the vertical bar's centre as a share of the width, `bar` its width as a share of the height. */
const nordic = (c: Context, w: number, h: number, ground: string, cross: string, at: number, bar: number, inner?: string, innerBar = 0) => {
  c.fillStyle = ground;
  c.fillRect(0, 0, w, h);
  const draw = (color: string, width: number) => {
    c.fillStyle = color;
    c.fillRect(0, h / 2 - (width * h) / 2, w, width * h);
    c.fillRect(at * w - (width * h) / 2, 0, width * h, h);
  };
  draw(cross, bar);
  if (inner) draw(inner, innerBar);
};

/** The Union Flag filling w×h (its bands in units of h/30). */
const unionJack = (c: Context, w: number, h: number) => {
  const unit = h / 30;
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.fillStyle = '#012169';
  c.fillRect(0, 0, w, h);
  const saltire = (color: string, width: number) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, h);
    c.moveTo(w, 0);
    c.lineTo(0, h);
    c.stroke();
  };
  saltire('#ffffff', unit * 6);
  // The red diagonals sit off-centre (counterchanged): each one only on one side of its white band.
  c.save();
  c.beginPath();
  c.moveTo(w / 2, h / 2);
  c.lineTo(0, 0);
  c.lineTo(0, h / 2);
  c.closePath();
  c.moveTo(w / 2, h / 2);
  c.lineTo(w, 0);
  c.lineTo(w / 2, 0);
  c.closePath();
  c.moveTo(w / 2, h / 2);
  c.lineTo(w, h);
  c.lineTo(w, h / 2);
  c.closePath();
  c.moveTo(w / 2, h / 2);
  c.lineTo(0, h);
  c.lineTo(w / 2, h);
  c.closePath();
  c.clip();
  saltire('#c8102e', unit * 4);
  c.restore();
  c.fillStyle = '#ffffff';
  c.fillRect(0, h / 2 - unit * 5, w, unit * 10);
  c.fillRect(w / 2 - unit * 5, 0, unit * 10, h);
  c.fillStyle = '#c8102e';
  c.fillRect(0, h / 2 - unit * 3, w, unit * 6);
  c.fillRect(w / 2 - unit * 3, 0, unit * 6, h);
  c.restore();
};

/** Canada's eleven-pointed maple leaf, centred at (x, y), `size` tall. */
const mapleLeaf = (c: Context, x: number, y: number, size: number, color: string) => {
  const half = [
    [0, -1], [0.14, -0.74], [0.3, -0.82], [0.24, -0.32], [0.56, -0.62], [0.5, -0.44], [0.86, -0.5], [0.76, -0.24],
    [0.9, -0.16], [0.5, 0.16], [0.58, 0.34], [0.06, 0.26], [0.06, 0.78],
  ];
  const points = [...half, ...[...half].reverse().map(([px, py]) => [-px, py])];
  c.beginPath();
  for (const [px, py] of points) c.lineTo(x + (px * size) / 2, y + (py * size) / 2);
  c.closePath();
  c.fillStyle = color;
  c.fill();
};

/** One trigram of the Taegukgi, its bars across the line from the centre; `broken` says which are split, from the centre out. */
const trigram = (c: Context, x: number, y: number, angle: number, h: number, broken: [boolean, boolean, boolean]) => {
  const length = h / 4;
  const bar = h / 24;
  const gap = h / 48;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = '#000000';
  broken.forEach((split, index) => {
    const offset = (index - 1) * (bar + gap) - bar / 2;
    if (split) {
      c.fillRect(offset, -length / 2, bar, length / 2 - bar / 2);
      c.fillRect(offset, bar / 2, bar, length / 2 - bar / 2);
    } else {
      c.fillRect(offset, -length / 2, bar, length);
    }
  });
  c.restore();
};

const DRAW: Record<FlagCode, (c: Context, w: number, h: number) => void> = {
  us: (c, w, h) => {
    hstripes(c, w, h, Array.from({ length: 13 }, (_, index) => (index % 2 === 0 ? '#b22234' : '#ffffff')));
    const cw = w * 0.4;
    const ch = (h * 7) / 13;
    c.fillStyle = '#3c3b6e';
    c.fillRect(0, 0, cw, ch);
    for (let row = 0; row < 9; row++) {
      const count = row % 2 === 0 ? 6 : 5;
      for (let column = 0; column < count; column++) {
        const x = (cw / 12) * (row % 2 === 0 ? 1 + column * 2 : 2 + column * 2);
        star(c, x, (ch / 10) * (row + 1), ch * 0.045, '#ffffff');
      }
    }
  },
  gb: (c, w, h) => unionJack(c, w, h),
  ca: (c, w, h) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#d80621';
    c.fillRect(0, 0, w / 4, h);
    c.fillRect((w * 3) / 4, 0, w / 4 + 1, h);
    mapleLeaf(c, w / 2, h / 2, h * 0.74, '#d80621');
  },
  au: (c, w, h) => {
    c.fillStyle = '#012169';
    c.fillRect(0, 0, w, h);
    unionJack(c, w / 2, h / 2);
    star(c, w / 4, h * 0.75, h * 0.13, '#ffffff', 7, 0.45);
    for (const [x, y, r] of [[0.75, 0.84, 0.065], [0.6, 0.46, 0.06], [0.75, 0.16, 0.06], [0.88, 0.4, 0.06]] as const) star(c, w * x, h * y, h * r, '#ffffff', 7, 0.45);
    star(c, w * 0.8, h * 0.56, h * 0.035, '#ffffff');
  },
  nz: (c, w, h) => {
    c.fillStyle = '#012169';
    c.fillRect(0, 0, w, h);
    unionJack(c, w / 2, h / 2);
    for (const [x, y, r] of [[0.75, 0.8, 0.075], [0.62, 0.44, 0.065], [0.75, 0.18, 0.06], [0.87, 0.38, 0.065]] as const) {
      star(c, w * x, h * y, h * r * 1.35, '#ffffff');
      star(c, w * x, h * y, h * r, '#c8102e');
    }
  },
  fr: (c, w, h) => vstripes(c, w, h, ['#002654', '#ffffff', '#ce1126']),
  nl: (c, w, h) => hstripes(c, w, h, ['#ae1c28', '#ffffff', '#21468b']),
  be: (c, w, h) => vstripes(c, w, h, ['#000000', '#fdda24', '#ef3340']),
  lu: (c, w, h) => hstripes(c, w, h, ['#ef3340', '#ffffff', '#00a3e0']),
  gr: (c, w, h) => {
    hstripes(c, w, h, Array.from({ length: 9 }, (_, index) => (index % 2 === 0 ? '#0d5eaf' : '#ffffff')));
    const side = (h * 5) / 9;
    c.fillStyle = '#0d5eaf';
    c.fillRect(0, 0, side, side);
    c.fillStyle = '#ffffff';
    c.fillRect(0, (side * 2) / 5, side, side / 5);
    c.fillRect((side * 2) / 5, 0, side / 5, side);
  },
  tr: (c, w, h) => {
    c.fillStyle = '#e30a17';
    c.fillRect(0, 0, w, h);
    circle(c, h * 0.5, h / 2, h * 0.25, '#ffffff');
    circle(c, h * 0.5625, h / 2, h * 0.2, '#e30a17');
    // The star's one point faces the crescent's opening, toward the hoist.
    star(c, h * 0.5 + h * 0.333, h / 2, h * 0.125, '#ffffff', 5, 0.382, -Math.PI / 2);
  },
  ph: (c, w, h) => {
    hstripes(c, w, h, ['#0038a8', '#ce1126']);
    const tip = (h * Math.sqrt(3)) / 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(tip, h / 2);
    c.lineTo(0, h);
    c.closePath();
    c.fillStyle = '#ffffff';
    c.fill();
    const sx = tip / 3;
    const sun = h * 0.09;
    c.fillStyle = '#fcd116';
    for (let ray = 0; ray < 8; ray++) {
      c.save();
      c.translate(sx, h / 2);
      c.rotate((ray * Math.PI) / 4);
      c.beginPath();
      c.moveTo(sun * 0.9, -sun * 0.35);
      c.lineTo(sun * 2.1, 0);
      c.lineTo(sun * 0.9, sun * 0.35);
      c.closePath();
      c.fill();
      c.restore();
    }
    circle(c, sx, h / 2, sun, '#fcd116');
    for (const [x, y] of [[h * 0.09, h * 0.1], [h * 0.09, h * 0.9], [tip - h * 0.13, h / 2]]) star(c, x, y, h * 0.05, '#fcd116');
  },
  th: (c, w, h) => hstripes(c, w, h, ['#a51931', '#f4f5f8', '#2d2a4a', '#f4f5f8', '#a51931'], [1, 1, 2, 1, 1]),
  co: (c, w, h) => hstripes(c, w, h, ['#fcd116', '#003893', '#ce1126'], [2, 1, 1]),
  za: (c, w, h) => {
    hstripes(c, w, h, ['#e03c31', '#001489']);
    // In units of a 3×2 flag: the green Y meets at x 1.2, the yellow-edged black triangle inside its arms.
    const ux = w / 3;
    const uy = h / 2;
    const arms = (color: string, width: number) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.lineJoin = 'miter';
      c.beginPath();
      c.moveTo(-0.6 * ux, -0.5 * uy);
      c.lineTo(1.2 * ux, h / 2);
      c.lineTo(w + 2, h / 2);
      c.moveTo(-0.6 * ux, h + 0.5 * uy);
      c.lineTo(1.2 * ux, h / 2);
      c.stroke();
    };
    arms('#ffffff', h / 3);
    arms('#007749', h / 5);
    const triangle = (color: string, top: number, apex: number) => {
      c.beginPath();
      c.moveTo(0, top * uy);
      c.lineTo(apex * ux, h / 2);
      c.lineTo(0, h - top * uy);
      c.closePath();
      c.fillStyle = color;
      c.fill();
    };
    triangle('#ffb81c', 0.26, 0.888);
    triangle('#000000', 0.433, 0.68);
  },
  et: (c, w, h) => {
    hstripes(c, w, h, ['#078930', '#fcdd09', '#da121a']);
    circle(c, w / 2, h / 2, h * 0.3, '#0f47af');
    // The yellow pentagram, outlined, with five rays between its points.
    const r = h * 0.22;
    c.strokeStyle = '#fcdd09';
    c.lineWidth = h * 0.028;
    c.lineJoin = 'round';
    c.beginPath();
    for (let index = 0; index <= 5; index++) {
      const angle = -Math.PI / 2 + ((index * 2) % 5) * ((Math.PI * 2) / 5);
      c.lineTo(w / 2 + Math.cos(angle) * r, h / 2 + Math.sin(angle) * r);
    }
    c.stroke();
    c.lineWidth = h * 0.018;
    for (let index = 0; index < 5; index++) {
      const angle = -Math.PI / 2 + Math.PI / 5 + (index * Math.PI * 2) / 5;
      c.beginPath();
      c.moveTo(w / 2 + Math.cos(angle) * r * 0.5, h / 2 + Math.sin(angle) * r * 0.5);
      c.lineTo(w / 2 + Math.cos(angle) * r * 1.15, h / 2 + Math.sin(angle) * r * 1.15);
      c.stroke();
    }
  },
  no: (c, w, h) => nordic(c, w, h, '#ba0c2f', '#ffffff', 8 / 22, 4 / 16, '#00205b', 2 / 16),
  se: (c, w, h) => nordic(c, w, h, '#006aa7', '#fecc02', 6 / 16, 2 / 10),
  dk: (c, w, h) => nordic(c, w, h, '#c8102e', '#ffffff', 14 / 37, 4 / 28),
  it: (c, w, h) => vstripes(c, w, h, ['#009246', '#ffffff', '#ce2b37']),
  in: (c, w, h) => {
    hstripes(c, w, h, ['#ff9933', '#ffffff', '#138808']);
    const r = h * 0.125;
    c.strokeStyle = '#000080';
    c.lineWidth = h * 0.018;
    c.beginPath();
    c.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = h * 0.008;
    c.beginPath();
    for (let spoke = 0; spoke < 24; spoke++) {
      const angle = (spoke * Math.PI) / 12;
      c.moveTo(w / 2, h / 2);
      c.lineTo(w / 2 + Math.cos(angle) * r, h / 2 + Math.sin(angle) * r);
    }
    c.stroke();
    circle(c, w / 2, h / 2, h * 0.025, '#000080');
  },
  de: (c, w, h) => hstripes(c, w, h, ['#000000', '#dd0000', '#ffce00']),
  kr: (c, w, h) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    // The taegeuk lies along the diagonal from the top-left corner: red above it, blue below.
    const r = h / 4;
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(Math.atan2(h, w));
    circle(c, 0, 0, r, '#0047a0');
    c.beginPath();
    c.arc(0, 0, r, Math.PI, Math.PI * 2);
    c.closePath();
    c.fillStyle = '#cd2e3a';
    c.fill();
    circle(c, -r / 2, 0, r / 2, '#cd2e3a');
    circle(c, r / 2, 0, r / 2, '#0047a0');
    c.restore();
    // The four trigrams on the diagonals: geon top-left, gam top-right, ri bottom-left, gon bottom-right.
    const out = r + h / 8 + h / 12;
    const corner = (dx: number, dy: number, broken: [boolean, boolean, boolean]) => {
      const turn = Math.atan2(dy * h, dx * w);
      trigram(c, w / 2 + Math.cos(turn) * out, h / 2 + Math.sin(turn) * out, turn, h, broken);
    };
    corner(-1, -1, [false, false, false]);
    corner(1, 1, [true, true, true]);
    corner(1, -1, [true, false, true]);
    corner(-1, 1, [false, true, false]);
  },
};

/** Draws one flag into the rectangle (x, y, w, h). */
export function drawFlag(c: Context, code: FlagCode, x: number, y: number, w: number, h: number): void {
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  DRAW[code](c, w, h);
  c.restore();
}
