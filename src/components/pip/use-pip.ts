import { useEffect, useMemo } from 'react';
import { useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { EXPR, bitmap, clamp01, crossFade, followsGaze, mix, smoother } from './led';

/** What the field with focus is, as Pip sees it */
export type PipFocus = 'none' | 'email' | 'secret';
export type PipStatus = 'idle' | 'loading' | 'success' | 'speaking';

const FOCUS = { none: 0, email: 1, secret: 2 } as const;
const STATUS = { idle: 0, loading: 1, success: 2, speaking: 3 } as const;
const TAU = Math.PI * 2;
/** Hands, in Pip's own coordinates (his 200 × 190 box): resting on the card's top edge, or over his screen */
export const HAND_REST: [number, number][] = [
  [8, 128],
  [152, 128],
];
export const HAND_COVER: [number, number][] = [
  [44, 60],
  [108, 60],
];
/** Seconds without input before Pip dozes off */
const SLEEP_AFTER = 9;

export type PipPose = {
  ty: number;
  rot: number;
  sx: number;
  sy: number;
  antenna: number;
  glow: number;
  red: number;
  cover: number;
};

export type PipController = {
  /** live LED levels, 266 dots, 0 … 1 */
  levels: SharedValue<number[]>;
  pose: SharedValue<PipPose>;
  /** 1 while his screen is red (an error or offline); changes only when that does, so the dots redraw only then */
  screenRed: SharedValue<number>;
  focus: (focus: PipFocus) => void;
  /** a key was typed; `length` is the email's length so far (for the reading gaze) */
  typed: (length: number) => void;
  /** something is wrong: crossed eyes, a shake, red lights */
  error: () => void;
  setStatus: (status: PipStatus) => void;
  /** the form is complete: star eyes and a little rise */
  setReady: (ready: boolean) => void;
  /** Pip was tapped */
  poke: () => void;
  /** keeps him asleep */
  setAsleep: (asleep: boolean) => void;
  /** no connection: red lights and a slashed Wi-Fi symbol on his screen, until it is set back */
  setOffline: (offline: boolean) => void;
};

/**
 * Pip's brain (the Pip Login design's live mode, for real inputs): events come in from the JS thread as counters
 * and flags; a frame callback on the UI thread picks his expression, gaze and body pose and cross-fades his face.
 */
/** Pip runs at most this many updates a second: plenty for his motion, and far cooler on a phone than 60–120 */
const MAX_FPS = 30;

/**
 * `active: false` stops his loop entirely (e.g. while he is off screen); he resumes where he was.
 */
export function usePip({ active = true }: { active?: boolean } = {}): PipController {
  const reduceMotion = useReducedMotion();
  // inputs (written from JS)
  const focusId = useSharedValue<number>(FOCUS.none);
  const statusId = useSharedValue<number>(STATUS.idle);
  const ready = useSharedValue(0);
  const asleep = useSharedValue(0);
  const offline = useSharedValue(0);
  const typedLength = useSharedValue(0);
  const typeCount = useSharedValue(0);
  const errorCount = useSharedValue(0);
  const pokeCount = useSharedValue(0);
  const inputCount = useSharedValue(0);
  // bookkeeping (UI thread)
  const clock = useSharedValue({
    seenType: 0,
    seenError: 0,
    seenPoke: 0,
    seenInput: 0,
    seenStatus: 0,
    typingAt: -99,
    errorAt: -99,
    pokeAt: -99,
    inputAt: 0,
    statusAt: 0,
    expr: EXPR.idle as number,
    prev: EXPR.idle as number,
    exprAt: 0,
    ty: 0,
    rot: 0,
    glow: 0,
    cover: 0,
    coverV: 0,
    lastRot: 0,
    lastFrame: 0,
    ledKey: -1,
  });
  // outputs (read by the drawing)
  const levels = useSharedValue<number[]>(bitmap(EXPR.idle, 0, 0, 0));
  const screenRed = useSharedValue(0);
  const pose = useSharedValue<PipPose>({ ty: 0, rot: 0, sx: 1, sy: 1, antenna: 0, glow: 0, red: 0, cover: 0 });

  const loop = useFrameCallback((frame) => {
    'worklet';
    const n = frame.timestamp / 1000;
    const c = clock.value;
    if (n - c.lastFrame < 1 / MAX_FPS - 0.002) return;
    const dt = c.lastFrame ? Math.min(0.1, n - c.lastFrame) : 1 / MAX_FPS;
    c.lastFrame = n;
    if (typeCount.value !== c.seenType) {
      c.seenType = typeCount.value;
      c.typingAt = n;
    }
    if (errorCount.value !== c.seenError) {
      c.seenError = errorCount.value;
      c.errorAt = n;
    }
    if (pokeCount.value !== c.seenPoke) {
      c.seenPoke = pokeCount.value;
      c.pokeAt = n;
    }
    if (inputCount.value !== c.seenInput) {
      c.seenInput = inputCount.value;
      c.inputAt = n;
    }
    if (statusId.value !== c.seenStatus) {
      c.seenStatus = statusId.value;
      c.statusAt = n;
    }
    if (c.inputAt === 0) c.inputAt = n;

    const sinceError = n - c.errorAt,
      sinceStatus = n - c.statusAt,
      sincePoke = n - c.pokeAt,
      typing = n - c.typingAt < 1.2,
      focus = focusId.value,
      status = statusId.value,
      erring = sinceError < 1.8;

    // the expression, by priority
    const want = erring
      ? EXPR.cross
      : offline.value
        ? EXPR.offline
        : asleep.value
        ? EXPR.sleepy
        : status === STATUS.loading
        ? EXPR.load
        : status === STATUS.success
          ? EXPR.heart
          : status === STATUS.speaking
          ? EXPR.happy
          : focus === FOCUS.secret
            ? EXPR.shy
            : focus === FOCUS.email && typing
              ? EXPR.read
              : sincePoke < 1.4
                ? EXPR.happy
                : ready.value
                  ? EXPR.star
                  : n - c.inputAt > SLEEP_AFTER
                    ? EXPR.sleepy
                    : Math.floor(n * 10) % 41 === 0
                      ? EXPR.blink
                      : EXPR.idle;
    if (want !== c.expr) {
      c.prev = c.expr;
      c.expr = want;
      c.exprAt = n;
    }

    // the gaze, in whole dots: reading along the email, down-left at the fields, or wandering
    let gx: number, gy: number;
    if (focus === FOCUS.email && typing) {
      gx = -2 + Math.min(1, typedLength.value / 16) * 3.2;
      gy = 2;
    } else if (focus !== FOCUS.none) {
      gx = -1.6;
      gy = 1.6;
    } else {
      gx = 1.6 * Math.sin(((n * TAU) / 7) * 2);
      gy = 0.5 * Math.sin((n * TAU) / 7);
    }
    const shift = (id: number): [number, number] => (followsGaze(id) ? [Math.round(gx), Math.round(gy)] : [0, 0]);
    const [ax, ay] = shift(c.prev);
    const [bx, by] = shift(c.expr);
    const since = n - c.exprAt;
    const k = c.expr === EXPR.blink || c.prev === EXPR.blink ? clamp01(since / 0.08) * 1.5 : clamp01(since / 0.34);
    // redraw the face only while it changes: a cross-fade, the loading ring, or the eyes moving to another dot
    const fading = k < 1;
    const ledKey = c.expr * 10000 + c.prev * 1000 + (ax + 5) * 100 + (ay + 5) * 10 + (bx + 5) + by * 0.1;
    if (fading || c.expr === EXPR.load || ledKey !== c.ledKey) {
      levels.value = crossFade(bitmap(c.prev, ax, ay, n), bitmap(c.expr, bx, by, n), Math.min(1, k));
      c.ledKey = fading || c.expr === EXPR.load ? -1 : ledKey;
    }

    // the body: a 2-s bob, rising when ready, jumping for joy, ducking behind his hands, sinking when sleepy
    const still = reduceMotion ? 0 : 1;
    let ty = 2 * Math.sin((n * TAU) / 2) * still;
    let rot = (focus === FOCUS.none ? Math.sin((n * TAU) / 7) * 0.6 : -0.7) * 5;
    if (ready.value && status === STATUS.idle) ty -= 12;
    if (status === STATUS.loading) {
      ty -= 14;
      rot += 3 * Math.sin(sinceStatus * TAU * 1.4) * still;
    }
    let sx = 1,
      sy = 1;
    if (status === STATUS.success) {
      const u = sinceStatus;
      ty -= 14 + (u < 0.6 ? 36 * Math.sin(Math.PI * clamp01(u / 0.6)) : 0) * still;
      const sq = u < 0.08 ? u / 0.08 : u > 0.52 && u < 0.64 ? 1 - (u - 0.52) / 0.12 : 0;
      sx = 1 + 0.05 * sq * still;
      sy = 1 - 0.05 * sq * still;
    }
    // talking: a quick, small bounce while he speaks
    if (status === STATUS.speaking) ty -= 3 * Math.abs(Math.sin(sinceStatus * TAU * 2.6)) * still;
    if (sincePoke < 0.5) ty -= 18 * Math.sin((Math.PI * sincePoke) / 0.5) * still;
    if (c.expr === EXPR.sleepy) ty += 24 * smoother(clamp01(since / 0.6));
    if (focus === FOCUS.secret) ty += 8;
    if (n - c.typingAt < 0.15) ty -= 3 * still;
    if (sinceError < 1.2) rot += 9 * Math.sin(sinceError * TAU * 2.2) * Math.exp(-2.2 * sinceError) * still;
    // ease the big moves so state changes glide instead of snapping
    c.ty = mix(c.ty, ty, 1 - Math.exp(-dt * 16));
    c.rot = mix(c.rot, rot, 1 - Math.exp(-dt * 20));

    // antenna lags the body; lights: green when ready, checking or happy, red on error
    const rotVel = c.rot - c.lastRot;
    c.lastRot = c.rot;
    const antenna = -rotVel * 6 - c.rot * 0.4 + 2.5 * Math.sin((n * TAU) / 2 + 1) * still;
    const lit = erring || offline.value || status !== STATUS.idle || ready.value ? 1 : 0;
    c.glow = mix(c.glow, lit, 1 - Math.exp(-dt * 12));
    const pulse = status === STATUS.loading ? 0.6 + 0.4 * Math.sin(sinceStatus * TAU * 2.4) : 1;

    // the hands spring over his screen while a password field has focus
    const coverTarget = focus === FOCUS.secret ? 1 : 0;
    c.coverV += ((coverTarget - c.cover) * 170 - c.coverV * 16) * dt;
    c.cover += c.coverV * dt;

    clock.value = c;
    const red = erring || offline.value ? 1 : 0;
    if (screenRed.value !== red) screenRed.value = red;
    pose.value = {
      ty: c.ty,
      rot: c.rot,
      sx,
      sy,
      antenna,
      glow: c.glow * pulse,
      red: erring || offline.value ? 1 : 0,
      cover: c.cover,
    };
  });

  useEffect(() => {
    loop.setActive(active);
  }, [active, loop]);

  return useMemo<PipController>(
    () => ({
      levels,
      pose,
      screenRed,
      focus: (next) => {
        focusId.set(FOCUS[next]);
        inputCount.set(inputCount.get() + 1);
      },
      typed: (length) => {
        typedLength.set(length);
        typeCount.set(typeCount.get() + 1);
        inputCount.set(inputCount.get() + 1);
      },
      error: () => {
        errorCount.set(errorCount.get() + 1);
        inputCount.set(inputCount.get() + 1);
      },
      setStatus: (status) => {
        statusId.set(STATUS[status]);
        inputCount.set(inputCount.get() + 1);
      },
      setReady: (value) => {
        ready.set(value ? 1 : 0);
      },
      poke: () => {
        pokeCount.set(pokeCount.get() + 1);
        inputCount.set(inputCount.get() + 1);
      },
      setAsleep: (value) => {
        asleep.set(value ? 1 : 0);
      },
      setOffline: (value) => {
        offline.set(value ? 1 : 0);
      },
    }),
    [asleep, offline, screenRed, errorCount, focusId, inputCount, levels, pokeCount, pose, ready, statusId, typeCount, typedLength],
  );
}
