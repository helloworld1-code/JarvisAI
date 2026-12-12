/**
 * Pip's face: a 19 × 14 LED matrix on a 164 × 124 screen, two eyes as 7 × 9 bitmaps at columns 2 and 10.
 * Ported from the Pip Login design (led.ts). Everything here runs as worklets on the UI thread.
 */

export const COLS = 19;
export const ROWS = 14;
export const DOTS = COLS * ROWS;
export const PITCH = 8; // px between dot centres
export const DOT = 5.4; // a dot's side
export const DOT_RADIUS = 1.8;
export const GLOW_R = 4.2; // a dot's glow disc, drawn on the blurred layer
export const OX = (164 - (COLS - 1) * PITCH) / 2;
export const OY = (124 - (ROWS - 1) * PITCH) / 2;

/** Expressions, by id (shared values hold the id) */
export const EXPR = {
  idle: 0,
  blink: 1,
  read: 2,
  star: 3,
  heart: 4,
  happy: 5,
  sleepy: 6,
  shy: 7,
  cross: 8,
  load: 9,
  off: 10,
  // no connection: a Wi-Fi symbol with a slash through it across the whole screen (drawn in red, see pip-figure)
  offline: 11,
} as const;

/** One eye per expression, 9 rows of 7 ('#' = lit), indexed by EXPR id. "load" is the spinning RING instead. */
const EYES: string[][] = [
  ['..###..', '.#####.', '#######', '#######', '#######', '#######', '.#####.', '..###..', '.......'],
  ['.......', '.......', '.......', '.......', '#######', '.......', '.......', '.......', '.......'],
  ['.......', '.......', '.......', '.#####.', '#######', '#######', '.#####.', '.......', '.......'],
  ['...#...', '...#...', '..###..', '#######', '..###..', '..#.#..', '.#...#.', '.......', '.......'],
  ['.......', '.##.##.', '#######', '#######', '.#####.', '..###..', '...#...', '.......', '.......'],
  ['.......', '.......', '..###..', '.#...#.', '#.....#', '.......', '.......', '.......', '.......'],
  ['.......', '.......', '.......', '.......', '.......', '#######', '.#####.', '.......', '.......'],
  ['.......', '.......', '.......', '.......', '.#####.', '#######', '.......', '.......', '.......'],
  ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#', '.......', '.......'],
  [],
  ['.......', '.......', '.......', '.......', '.......', '.......', '.......', '.......', '.......'],
];
/**
 * The offline face, the whole 19 × 14 matrix: three Wi-Fi arcs and the dot, with a slash from top left to bottom right
 * and a dark gap beside it so the slash reads clearly.
 */
const OFFLINE: number[] = (() => {
  const rows = [
    '...................',
    '...................',
    '.....#########.....',
    '...##.........##...',
    '..#.............#..',
    '...................',
    '.......#####.......',
    '......#.....#......',
    '...................',
    '...................',
    '........###........',
    '.........#.........',
    '...................',
    '...................',
  ];
  const g = rows.flatMap((row) => row.split('').map((cell) => (cell === '#' ? 1 : 0)));
  for (let x = 2; x <= 16; x++) {
    const y = Math.round(1 + ((x - 2) * 11) / 14);
    g[y * COLS + x] = 1;
    if (x + 1 < COLS) g[y * COLS + x + 1] = 0;
    if (y + 1 < ROWS && x + 1 < COLS) g[(y + 1) * COLS + x + 1] = 0;
  }
  // put the slash back where the gap of the dot before it cut into it
  for (let x = 2; x <= 16; x++) g[Math.round(1 + ((x - 2) * 11) / 14) * COLS + x] = 1;
  return g;
})();

/** The loading ring: 8 dots (column, row) in a 7 × 8 box, a bright head chasing round at 1.6 turns/s */
const RING = [
  [3, 1],
  [5, 2],
  [6, 4],
  [5, 6],
  [3, 7],
  [1, 6],
  [0, 4],
  [1, 2],
];
const EYE_COLS = [2, 10];

export const clamp01 = (v: number) => {
  'worklet';
  return Math.min(1, Math.max(0, v));
};
export const mix = (a: number, b: number, k: number) => {
  'worklet';
  return a + (b - a) * k;
};
/** Smootherstep for 0 … 1 */
export const smoother = (t: number) => {
  'worklet';
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** A fixed pseudo-random number in 0 … 1 for each integer i */
export const hash = (i: number) => {
  'worklet';
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Expressions whose eyes stay centred (the gaze doesn't move them) */
export const followsGaze = (id: number) => {
  'worklet';
  return id === EXPR.idle || id === EXPR.blink || id === EXPR.read || id === EXPR.off;
};

/** The matrix for one expression, shifted by (gx, gy) whole dots; maskLeft / maskRight leave that eye dark */
export function bitmap(id: number, gx: number, gy: number, t: number, maskLeft = false, maskRight = false): number[] {
  'worklet';
  if (id === EXPR.offline) return OFFLINE.slice();
  const g: number[] = new Array(DOTS).fill(0);
  for (let ei = 0; ei < 2; ei++) {
    if ((ei === 0 && maskLeft) || (ei === 1 && maskRight)) continue;
    const ex = EYE_COLS[ei];
    if (id === EXPR.load) {
      for (let j = 0; j < RING.length; j++) {
        const ph = (((j / 8 - t * 1.6) % 1) + 1) % 1;
        g[(3 + RING[j][1]) * COLS + ex + RING[j][0]] = 0.25 + 0.75 * Math.pow(1 - ph, 3);
      }
      continue;
    }
    const eye = EYES[id];
    for (let r = 0; r < 9; r++)
      for (let c = 0; c < 7; c++)
        if (eye[r][c] === '#') {
          const x = ex + c + gx,
            y = 2 + r + gy;
          if (x >= 0 && x < COLS && y >= 0 && y < ROWS) g[y * COLS + x] = 1;
        }
  }
  return g;
}

/** Cross-fades matrix A into B at k: each dot waits a fixed random 0 … 40 % of the fade, then switches over 60 % */
/** Each dot's fixed fade delay (0 … 0.4), worked out once instead of every frame */
const DELAYS: number[] = Array.from({ length: DOTS }, (_, i) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return (v - Math.floor(v)) * 0.4;
});

export function crossFade(A: number[], B: number[], k: number): number[] {
  'worklet';
  if (k >= 1) return B;
  const out: number[] = new Array(DOTS);
  for (let i = 0; i < DOTS; i++) out[i] = mix(A[i], B[i], smoother(clamp01((k - DELAYS[i]) / 0.6)));
  return out;
}
