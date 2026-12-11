import type { ViewStyle } from 'react-native';

/**
 * The loading Pip, shared by the web version (pip-loader.web.tsx, animated by CSS in the page itself so it moves
 * before the app's scripts load) and the phone version (pip-loader.tsx, Reanimated): a small white head with a dark
 * screen whose two eyes are rings of 8 LED dots, a bright dot chasing round each ring (Pip's "load" face on the sign-in
 * screen, 1.6 turns a second), and an antenna whose green ball glows softly. Only opacity changes, so it stays gentle
 * with Reduce Motion on. Type-only React Native import: app/+html.tsx reads these numbers too.
 */

/** Pip's head; his ears stick out EAR_OUT on each side and the antenna rises ANTENNA_UP above it */
const HEAD = { width: 92, height: 80, radius: 34 };
const EAR_OUT = 5;
const ANTENNA_UP = 25;
const SCREEN = { left: 8, top: 8, width: 76, height: 58, radius: 24 };
const EAR = { top: 24, width: 9, height: 26, radius: 5 };
const STEM = { left: 44.5, width: 3, height: 18 };
const BALL = 11;
/** One LED dot; dots sit on a 4-pixel grid on the screen (Pip's 19 × 14 matrix at half his sign-in size) */
const DOT = 3;
const PITCH = 4;
const RIM = 0.5;

const COLORS = {
  head: '#F4F2EE',
  rim: 'rgba(48,40,28,0.14)',
  ear: '#E4E1DA',
  screen: '#111214',
  stem: '#CFCBC2',
  ball: '#8FF0C2',
  lit: '#F6F4EC',
};

/** One ring's 8 dots as (column, row) inside a 7 × 8 box, clockwise from the top (Pip's RING in pip/led.ts) */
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
/** The left edge of each eye on the matrix, and the row the rings start on (as in pip/led.ts) */
const EYE_COLUMNS = [2, 10];
const RING_ROW = 3;

/** Every dot of both eyes: where it sits on the screen, and its place in its ring (0 lights first) */
export const RING_DOTS = EYE_COLUMNS.flatMap((eye) =>
  RING.map(([column, row], step) => ({
    key: `${eye}-${step}`,
    step,
    left: 0.5 + (eye + column) * PITCH,
    top: 1.5 + (RING_ROW + row) * PITCH,
  })),
);

/** One trip round a ring (1.6 turns a second), and how much later each next dot lights */
export const TURN_MS = 625;
export const STEP_MS = TURN_MS / RING.length;
/** A dot fades from full to DIM over one turn, fast at first: Pip's 0.25 + 0.75 × (1 − t)³ is this ease-out curve */
export const DIM = 0.25;
export const FADE_CURVE = [0.33, 1, 0.68, 1] as const;

/** The antenna ball's slow glow, and the short fade the drawing comes in with (so a brief cover doesn't flash) */
export const GLOW_MS = 1600;
export const GLOW_LOW = 0.45;
export const APPEAR_MS = 160;
export const APPEAR_CURVE = [0.23, 1, 0.32, 1] as const;

/** The drawing's parts, as plain style objects (the web version puts them inline, so they're in the server's page) */
export const PARTS = {
  // the whole drawing, antenna and ears included, so nothing hangs outside the box it's laid out in
  box: { width: HEAD.width + EAR_OUT * 2, height: HEAD.height + ANTENNA_UP },
  stem: {
    position: 'absolute',
    left: EAR_OUT + STEM.left,
    top: ANTENNA_UP - 16,
    width: STEM.width,
    height: STEM.height,
    borderRadius: 2,
    backgroundColor: COLORS.stem,
  },
  ball: {
    position: 'absolute',
    left: EAR_OUT + HEAD.width / 2 - BALL / 2,
    top: 0,
    width: BALL,
    height: BALL,
    borderRadius: BALL / 2,
    backgroundColor: COLORS.ball,
  },
  leftEar: { position: 'absolute', left: 0, top: ANTENNA_UP + EAR.top, width: EAR.width, height: EAR.height, borderRadius: EAR.radius, borderWidth: RIM, borderColor: COLORS.rim, backgroundColor: COLORS.ear },
  rightEar: { position: 'absolute', right: 0, top: ANTENNA_UP + EAR.top, width: EAR.width, height: EAR.height, borderRadius: EAR.radius, borderWidth: RIM, borderColor: COLORS.rim, backgroundColor: COLORS.ear },
  head: {
    position: 'absolute',
    left: EAR_OUT,
    top: ANTENNA_UP,
    width: HEAD.width,
    height: HEAD.height,
    borderRadius: HEAD.radius,
    borderWidth: RIM,
    borderColor: COLORS.rim,
    backgroundColor: COLORS.head,
  },
  screen: {
    position: 'absolute',
    left: SCREEN.left,
    top: SCREEN.top,
    width: SCREEN.width,
    height: SCREEN.height,
    borderRadius: SCREEN.radius,
    overflow: 'hidden',
    backgroundColor: COLORS.screen,
  },
  // DIM until its first turn comes round
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: 1, backgroundColor: COLORS.lit, opacity: DIM },
} satisfies Record<string, ViewStyle>;

/** Three LED dots for buttons and small spaces: each brightens in turn */
export const DOTS = { size: 5, gap: 4, radius: 1.5, waveMs: 1100, stepMs: 150, dim: 0.25 };
export const DOTS_PARTS = {
  row: { flexDirection: 'row', alignItems: 'center', gap: DOTS.gap },
  dot: { width: DOTS.size, height: DOTS.size, borderRadius: DOTS.radius, opacity: DOTS.dim },
} satisfies Record<string, ViewStyle>;
