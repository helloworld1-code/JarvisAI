import {
  Blur,
  Canvas,
  Circle,
  Group,
  LinearGradient,
  Oval,
  Paint,
  Path,
  Picture,
  RadialGradient,
  Rect,
  RoundedRect,
  Shadow,
  Skia,
  rect,
  rrect,
  vec,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';

import { BOX } from './geometry';
import { COLS, DOT, DOT_RADIUS, GLOW_R, OX, OY, PITCH, ROWS } from './led';
import { HAND_COVER, HAND_REST, type PipController } from './use-pip';

/**
 * Pip, drawn in his own 200 × 190 box (the Pip Login design's units). The canvas reaches past that box (BOX) so the
 * antenna, ears, jumps and hands stay in view. Load this module lazily (see auth-ui): it needs Skia's engine.
 */

// Skia objects are made on first use, not at import: on the web, Skia's engine loads after this file is imported
const LIT = 'rgb(246,244,236)';
const UNLIT = 'rgba(255,255,255,0.04)';
const GLOW = 'rgb(220,255,236)';
// the screen when something is wrong (offline): red dots and a red glow
const LIT_RED = 'rgb(255,112,102)';
const GLOW_RED = 'rgb(255,96,88)';

const GREEN = { ball: ['#f2fff9', '#8ff0c2', '#3fbf86'], halo: 'rgba(143,240,194,0.55)', ear: '#8ff0c2' };
const RED = { ball: ['#fff1ef', '#ff7a6e', '#e5484d'], halo: 'rgba(255,110,100,0.55)', ear: '#ff6b61' };

type FigureProps = { pip: PipController; scale: number; style?: StyleProp<ViewStyle>; onPoke?: () => void };

const canvasSize = (scale: number) => ({ width: BOX.w * scale, height: BOX.h * scale });

/** Pip's body and head: draw this behind the card */
export function PipBody({ pip, scale, style, onPoke }: FigureProps) {
  const { levels, pose } = pip;
  const screen = useMemo(() => rrect(rect(18, 20, 164, 124), 52, 52), []);
  const body = useDerivedValue(() => [
    { translateY: pose.value.ty },
    { rotate: (pose.value.rot * Math.PI) / 180 },
    { scaleX: pose.value.sx },
    { scaleY: pose.value.sy },
  ]);
  const antenna = useDerivedValue(() => [{ rotate: (pose.value.antenna * Math.PI) / 180 }]);
  const glowOpacity = useDerivedValue(() => pose.value.glow);
  const haloOpacity = useDerivedValue(() => pose.value.glow * 0.9);
  const ballColors = useDerivedValue(() => (pose.value.red ? RED.ball : GREEN.ball));
  const haloColors = useDerivedValue(() => [pose.value.red ? RED.halo : GREEN.halo, 'rgba(0,0,0,0)']);
  const earColor = useDerivedValue(() => (pose.value.red ? RED.ear : GREEN.ear));

  // the LED matrix: sharp dots, and a glow layer that is blurred
  const dots = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, 164, 124));
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    const lit = Skia.Color(pip.screenRed.value ? LIT_RED : LIT),
      unlit = Skia.Color(UNLIT);
    const v = levels.value;
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const px = OX + x * PITCH,
          py = OY + y * PITCH;
        const r = Skia.RRectXY(Skia.XYWHRect(px - DOT / 2, py - DOT / 2, DOT, DOT), DOT_RADIUS, DOT_RADIUS);
        paint.setColor(unlit);
        canvas.drawRRect(r, paint);
        const level = v[y * COLS + x];
        if (level > 0.01) {
          paint.setColor(lit);
          paint.setAlphaf(level);
          canvas.drawRRect(r, paint);
        }
      }
    return recorder.finishRecordingAsPicture();
  });
  const glow = useDerivedValue(() => {
    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, 164, 124));
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(pip.screenRed.value ? GLOW_RED : GLOW));
    const v = levels.value;
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const level = v[y * COLS + x];
        if (level > 0.01) {
          paint.setAlphaf(level * 0.8);
          canvas.drawCircle(OX + x * PITCH, OY + y * PITCH, GLOW_R, paint);
        }
      }
    return recorder.finishRecordingAsPicture();
  });

  return (
    <Pressable
      accessibilityRole="image"
      accessibilityLabel="Jarvis the robot"
      onPress={onPoke}
      style={StyleSheet.flatten([canvasSize(scale), style])}>
      <Canvas style={canvasSize(scale)}>
        <Group transform={[{ scale }, { translateX: -BOX.x }, { translateY: -BOX.y }]}>
          <Group origin={vec(100, 190)} transform={body}>
            {/* ears, behind the head */}
            {[-12, 190].map((x, i) => (
              <Group key={x}>
                <RoundedRect x={x} y={54} width={22} height={60} r={11}>
                  <LinearGradient
                    start={vec(i ? x + 22 : x, 0)}
                    end={vec(i ? x : x + 22, 0)}
                    colors={['#cfcbc2', '#ebe8e2', '#f6f4f0']}
                    positions={[0, 0.55, 1]}
                  />
                </RoundedRect>
                <RoundedRect x={i ? x + 10 : x + 6} y={78} width={6} height={12} r={3} color="#bfbab0" />
                <RoundedRect x={i ? x + 10 : x + 6} y={78} width={6} height={12} r={3} color={earColor} opacity={glowOpacity} />
              </Group>
            ))}
            {/* antenna: stem, halo, ball and its glow, swinging from its foot */}
            <Group origin={vec(100, 6)} transform={antenna}>
              <RoundedRect x={98} y={-26} width={4} height={34} r={2}>
                <LinearGradient start={vec(98, 0)} end={vec(102, 0)} colors={['#c9c5bc', '#e4e1da', '#bdb8ae']} />
              </RoundedRect>
              <Circle cx={100} cy={-31} r={27} opacity={haloOpacity}>
                <RadialGradient c={vec(100, -31)} r={27 * 0.7} colors={haloColors} />
              </Circle>
              <Circle cx={100} cy={-31} r={11}>
                <RadialGradient c={vec(96.5, -34.4)} r={15} colors={['#ffffff', '#eeebe5', '#c8c3b9']} positions={[0.18, 0.46, 1]} />
              </Circle>
              <Circle cx={100} cy={-31} r={11} opacity={glowOpacity}>
                <RadialGradient c={vec(96.9, -34)} r={15} colors={ballColors} positions={[0.16, 0.52, 1]} />
              </Circle>
            </Group>
            {/* head */}
            <RoundedRect x={0} y={0} width={200} height={172} r={74}>
              <RadialGradient
                c={vec(60, 27.5)}
                r={240}
                colors={['#ffffff', '#f4f2ee', '#e2dfd8', '#d3cfc6']}
                positions={[0, 0.36, 0.78, 1]}
              />
              <Shadow dx={-12} dy={-16} blur={14} color="rgba(70,60,40,0.12)" inner />
              <Shadow dx={10} dy={12} blur={10} color="rgba(255,255,255,0.95)" inner />
            </RoundedRect>
            <Oval x={30} y={10} width={84} height={22} opacity={0.95}>
              <RadialGradient c={vec(72, 21)} r={42} colors={['rgba(255,255,255,0.95)', 'rgba(255,255,255,0)']} positions={[0, 0.7]} />
              <Blur blur={2} />
            </Oval>
            {/* bezel and screen */}
            <RoundedRect x={14} y={16} width={172} height={132} r={56}>
              <LinearGradient start={vec(14, 16)} end={vec(186, 148)} colors={['#2a2b2e', '#111214', '#1c1d20']} positions={[0, 0.6, 1]} />
            </RoundedRect>
            <Group clip={screen}>
              <Rect x={18} y={20} width={164} height={124}>
                <RadialGradient c={vec(100, 69.6)} r={190} colors={['#121316', '#0a0a0b']} positions={[0, 0.7]} />
              </Rect>
              <Group
                transform={[{ translateX: 18 }, { translateY: 20 }]}
                layer={
                  <Paint opacity={0.75}>
                    <Blur blur={4} />
                  </Paint>
                }>
                <Picture picture={glow} />
              </Group>
              <Group transform={[{ translateX: 18 }, { translateY: 20 }]}>
                <Picture picture={dots} />
              </Group>
              {/* glass sheen and a thin highlight arc */}
              <Rect x={18} y={20} width={164} height={124}>
                <RadialGradient
                  c={vec(67, 7.6)}
                  r={150}
                  colors={['rgba(255,255,255,0.16)', 'rgba(255,255,255,0)']}
                  positions={[0, 0.45]}
                />
              </Rect>
              <Path path="M40 43A48 15 0 0 1 136 43" style="stroke" strokeWidth={2} color="rgba(255,255,255,0.18)" transform={[{ rotate: -0.14 }]} origin={vec(88, 43)} />
            </Group>
          </Group>
        </Group>
      </Canvas>
    </Pressable>
  );
}

/** Pip's two hands: draw this over the card, at the same place and scale as PipBody */
export function PipHands({ pip, scale, style }: Omit<FigureProps, 'onPoke'>) {
  return (
    // Skia's web canvas takes one style object, not React Native's nested arrays
    <Canvas pointerEvents="none" style={StyleSheet.flatten([canvasSize(scale), style])}>
      <Group transform={[{ scale }, { translateX: -BOX.x }, { translateY: -BOX.y }]}>
        <PipHand pip={pip} side={0} />
        <PipHand pip={pip} side={1} />
      </Group>
    </Canvas>
  );
}

/** One hand: resting on the card's edge, or (cover → 1) turned in, enlarged and over his screen */
function PipHand({ pip, side }: { pip: PipController; side: 0 | 1 }) {
  const { pose } = pip;
  const transform = useDerivedValue(() => {
    const k = pose.value.cover;
    const x = HAND_REST[side][0] + (HAND_COVER[side][0] - HAND_REST[side][0]) * k;
    const lift = Math.min(0, pose.value.ty * 0.1) * (1 - k);
    const y = HAND_REST[side][1] + (HAND_COVER[side][1] - HAND_REST[side][1]) * k + lift + pose.value.ty * k;
    return [
      { translateX: x + pose.value.rot * 0.6 * (1 - k) },
      { translateY: y },
      { rotate: ((side ? -1 : 1) * -14 * k * Math.PI) / 180 },
      { scale: 1 + 0.35 * k },
    ];
  });
  return (
    <Group origin={vec(24, 16)} transform={transform}>
      <RoundedRect x={0} y={0} width={48} height={32} r={16}>
        <RadialGradient c={vec(14.4, 5.8)} r={62} colors={['#ffffff', '#f0eee9', '#d8d4cb']} positions={[0, 0.45, 1]} />
        <Shadow dx={-3} dy={-5} blur={4.5} color="rgba(70,60,40,0.13)" inner />
        <Shadow dx={3} dy={3} blur={3} color="rgba(255,255,255,0.9)" inner />
      </RoundedRect>
      {[16, 24, 32].map((x) => (
        <RoundedRect key={x} x={x} y={4} width={1.5} height={10} r={1} color="rgba(0,0,0,0.1)" />
      ))}
    </Group>
  );
}
