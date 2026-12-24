import {
  Suspense,
  createContext,
  lazy,
  useContext,
  useRef,
  useEffect,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  Keyframe,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useNetworkState } from 'expo-network';
import { SymbolView } from 'expo-symbols';

import Head from '@/components/page-head';
import { DotGrid } from '@/components/dot-grid';
import { BOX, CARD_EDGE } from '@/components/pip/geometry';
import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { usePip, type PipController } from '@/components/pip/use-pip';
import { useKeyboardReveal } from '@/hooks/use-keyboard-reveal';
import { skiaReady } from '@/lib/skia-ready';
import { FONT, usePipColors } from '@/theme/pip';
import { LoadingDots } from '@/components/loading/loading-dots';

export { FONT, useStableColorScheme } from '@/theme/pip';

// Pip's drawing needs Skia, so it loads lazily and only on a device or in the browser, never during server rendering
// (on the web, Skia's engine is fetched the first time Pip appears; see skia-ready.ts)
const loadPip = () => skiaReady().then(() => import('@/components/pip/pip-figure'));
const PipBody = lazy(() => loadPip().then((m) => ({ default: m.PipBody })));
const PipHands = lazy(() => loadPip().then((m) => ({ default: m.PipHands })));
const canDrawPip = Platform.OS !== 'web' || typeof window !== 'undefined';

const PipContext = createContext<PipController | null>(null);
/** Scrolls a focused field into view above the keyboard (provided by AuthShell) */
const RevealContext = createContext<((field: ComponentRef<typeof View> | null) => void) | null>(null);

/**
 * True on the web when the window is short (a laptop screen, a shrunk browser or desktop app window): the sign-in
 * card tightens its spacing, fields and buttons so it fits instead of making you scroll. Phones keep the roomy layout.
 */
export const CompactContext = createContext(false);
export const useCompact = () => useContext(CompactContext);
/** The Pip of the surrounding AuthShell, for fields and screens that want him to react */
export const usePipContext = () => useContext(PipContext);

const useColors = usePipColors;

type AuthShellProps = {
  title: string;
  subtitle?: string;
  /** the small mono caption above the title */
  caption?: string;
  /** pass the screen's own Pip (from usePip) to make him react to its submit; otherwise the shell makes one */
  pip?: PipController;
  /** the form is complete: Pip gets star eyes */
  ready?: boolean;
  children: ReactNode;
};

/** A sign-in card with Pip the robot peeking over its top edge (the Pip Login design) */
export function AuthShell({ title, subtitle, caption = 'Jarvis', pip, ready = false, children }: AuthShellProps) {
  const own = usePip();
  const controller = pip ?? own;
  const c = useColors();
  const { width, height } = useWindowDimensions();
  // desktop: a welcome panel beside the card
  const desktop = width >= 960;
  const compact = Platform.OS === 'web' && height < 900;
  const cardWidth = desktop ? 480 : Math.min(width - 32, 520);
  const wide = cardWidth > 440;

  const { scrollRef, contentRef, reveal } = useKeyboardReveal(96);

  useEffect(() => controller.setReady(ready), [controller, ready]);

  // offline: Pip's screen turns red with a slashed Wi-Fi symbol, and the card says why nothing will work
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  useEffect(() => controller.setOffline(offline), [controller, offline]);

  return (
    <PipContext.Provider value={controller}>
      <RevealContext.Provider value={reveal}>
      <CompactContext.Provider value={compact}>
      <Head>
        <title>{`${title} · JarvisAI`}</title>
      </Head>
      {/* "padding" on both platforms: Android apps are edge-to-edge, so only padding lifts content above the keyboard */}
      <KeyboardAvoidingView
        style={[styles.page, { backgroundColor: c.page, experimental_backgroundImage: c.glow }]}
        behavior="padding">
        <DotGrid />
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.scroll, compact && { paddingVertical: 12 }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
          <View ref={contentRef} collapsable={false} style={desktop ? styles.desktopRow : undefined}>
          {desktop ? (
            <View style={styles.welcome}>
              <Text style={[styles.caption, { color: c.muted }]}>Jarvis</Text>
              <Text style={[styles.welcomeTitle, { color: c.ink }]}>Your AI assistant, with a little robot friend.</Text>
              {[
                ['Chats, projects and saved replies', 'Saved to your account and on every device you sign in on.'],
                ['Talk, don\u2019t type', 'Hands-free voice mode reads replies out loud.'],
                ['Meet Jarvis', 'He reads along as you type \u2014 and never peeks at your password.'],
              ].map(([heading, body]) => (
                <View key={heading} style={styles.welcomeRow}>
                  <View style={[styles.welcomeDot, { backgroundColor: c.ink }]} />
                  <View style={styles.welcomeCopy}>
                    <Text style={[styles.welcomeHeading, { color: c.ink }]}>{heading}</Text>
                    <Text style={[styles.welcomeBody, { color: c.muted }]}>{body}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          <PipPeekCard pip={controller} width={cardWidth} compact={compact} cardStyle={{ padding: compact ? 28 : wide ? 44 : 26 }}>
            <Text style={[styles.caption, { color: c.muted }]}>{caption}</Text>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: c.ink, fontSize: compact ? 32 : wide ? 40 : 34, letterSpacing: wide ? -1.2 : -1 }, compact && { marginTop: 8 }]}>
              {title}
            </Text>
            {subtitle ? <Text style={[styles.subtitle, { color: c.muted }]}>{subtitle}</Text> : null}
            <View style={[styles.content, compact && { gap: 10, marginTop: 18 }]}>
              {offline ? <AuthMessage error>Jarvis is offline. Reconnect to the internet to continue.</AuthMessage> : null}
              {children}
            </View>
          </PipPeekCard>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </CompactContext.Provider>
      </RevealContext.Provider>
    </PipContext.Provider>
  );
}

/**
 * Pip peeking over the top edge of a card (the Pip Login design): his body is drawn behind the card, his hands on its
 * edge. Used by the sign-in screens and the home screen.
 */
export function PipPeekCard({
  pip,
  width,
  children,
  cardStyle,
  bubble,
  compact = false,
}: {
  pip: PipController;
  width: number;
  /** a smaller Pip and less room above the card, for short windows */
  compact?: boolean;
  children: ReactNode;
  cardStyle?: StyleProp<ViewStyle>;
  /** something floating beside Pip's head, like a thought bubble */
  bubble?: ReactNode;
}) {
  const c = useColors();
  // the card is glass on Apple devices (see components/glass/material.tsx); Pip's body shows softly through it
  const glass = useGlassMode();
  const dark = useIsDark();
  // Pip is drawn in his design's units; on a phone he is a little larger relative to the card than in the design
  const scale = Math.min(compact ? 0.68 : 0.9, Math.max(0.55, (width / 680) * 1.3));
  const headroom = 190 * scale;
  const pipLeft = width * 0.74 - (100 - BOX.x) * scale;
  const pipTop = headroom + (BOX.y - CARD_EDGE) * scale;
  return (
    <View style={{ width, paddingTop: headroom }}>
      {canDrawPip ? (
        <Suspense fallback={null}>
          <PipBody pip={pip} scale={scale} onPoke={pip.poke} style={[styles.pip, { left: pipLeft, top: pipTop }]} />
        </Suspense>
      ) : null}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong'), cardStyle]}>
        <GlassBackdrop mode={glass} dark={dark} />
        {children}
      </View>
      {bubble ? (
        // up and to the left of his head, its tail pointing at him
        <View style={{ position: 'absolute', top: 8 * scale, right: width * 0.26 + 96 * scale, zIndex: 3 }}>{bubble}</View>
      ) : null}
      {canDrawPip ? (
        <Suspense fallback={null}>
          <PipHands pip={pip} scale={scale} style={[styles.pip, { left: pipLeft, top: pipTop }]} />
        </Suspense>
      ) : null}
    </View>
  );
}

/**
 * Pip on his own, about `size` points wide (the phone's empty chat uses 60): his head and screen with no card, so no
 * hands resting on its edge. The canvas reaches past his box for the antenna and ears, so leave room above him.
 */
export function PipMark({ pip, size }: { pip: PipController; size: number }) {
  const scale = size / 200;
  // his head is a 200 × 172 box; the antenna reaches about 40 units above it
  return (
    <View style={{ width: size, height: 172 * scale, marginTop: 40 * scale }}>
      {canDrawPip ? (
        <Suspense fallback={null}>
          <PipBody pip={pip} scale={scale} onPoke={pip.poke} style={[styles.pip, { left: BOX.x * scale, top: BOX.y * scale }]} />
        </Suspense>
      ) : null}
    </View>
  );
}

type FieldProps = TextInputProps & {
  label: string;
  /** shown in red inside the field's right end, and turns the field red */
  error?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A pill field: a grey label, then the value. Email fields check themselves when you leave them. */
export function Field({ label, error, onFocus, onBlur, onChangeText, keyboardType, value, ...props }: FieldProps) {
  const pip = usePipContext();
  const c = useColors();
  const isEmail = keyboardType === 'email-address';
  const [invalid, setInvalid] = useState('');
  return (
    <FieldShell label={label} error={error || invalid}>
      {(setFocused) => (
        <TextInput
          {...props}
          value={value}
          keyboardType={keyboardType}
          placeholderTextColor={c.placeholder}
          selectionColor={c.ink}
          onFocus={(e) => {
            setFocused(true);
            pip?.focus(isEmail ? 'email' : 'none');
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            pip?.focus('none');
            if (isEmail && value && !EMAIL_OK.test(value.trim())) {
              setInvalid(value.includes('@') && !value.split('@')[1]?.includes('.') ? 'Add the domain' : 'Check the email');
              pip?.error();
            }
            onBlur?.(e);
          }}
          onChangeText={(text) => {
            if (invalid) setInvalid('');
            pip?.typed(text.length);
            onChangeText?.(text);
          }}
          style={[styles.input, { color: c.ink }]}
        />
      )}
    </FieldShell>
  );
}

/** A pill password field with Show / Hide; Pip covers his eyes while it has focus */
export function PasswordField({ label, error, onFocus, onBlur, onChangeText, ...props }: FieldProps) {
  const pip = usePipContext();
  const c = useColors();
  const [visible, setVisible] = useState(false);
  return (
    <FieldShell
      label={label}
      error={error}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible(!visible)}
          hitSlop={12}
          style={({ pressed }) => [styles.eye, pressed && { opacity: 0.6 }]}>
          <SymbolView
            name={
              visible
                ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                : { ios: 'eye', android: 'visibility', web: 'visibility' }
            }
            tintColor={c.muted}
            size={20}
            fallback={<Text style={[styles.toggle, { color: c.muted }]}>{visible ? 'Hide' : 'Show'}</Text>}
          />
        </Pressable>
      }>
      {(setFocused) => (
        <TextInput
          {...props}
          secureTextEntry={!visible}
          placeholderTextColor={c.placeholder}
          selectionColor={c.ink}
          onFocus={(e) => {
            setFocused(true);
            pip?.focus('secret');
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            pip?.focus('none');
            onBlur?.(e);
          }}
          onChangeText={(text) => {
            pip?.typed(text.length);
            onChangeText?.(text);
          }}
          style={[styles.input, { color: c.ink }]}
        />
      )}
    </FieldShell>
  );
}

/** The pill around a field: label, value, an error hint on the right, a shake when an error appears */
function FieldShell({
  label,
  error,
  trailing,
  children,
}: {
  label: string;
  error?: string;
  trailing?: ReactNode;
  children: (setFocused: (focused: boolean) => void) => ReactNode;
}) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  const reveal = useContext(RevealContext);
  const fieldRef = useRef<ComponentRef<typeof View>>(null);
  // once the field has focus, lift it (and what follows it) above the keyboard
  useEffect(() => {
    if (focused) reveal?.(fieldRef.current);
  }, [focused, reveal]);
  const shake = useSharedValue(0);
  const shaking = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  useEffect(() => {
    if (!error) return;
    shake.set(withSequence(
      withTiming(7, { duration: 45 }),
      withTiming(-6, { duration: 70 }),
      withTiming(4, { duration: 60 }),
      withTiming(-2, { duration: 55 }),
      withTiming(0, { duration: 50 }),
    ));
  }, [error, shake]);
  const compact = useCompact();
  const rim = error ? c.errorRim : focused ? c.ink : c.fieldRim;
  const fill = error ? c.errorFill : focused ? c.fieldFocus : c.field;
  return (
    <View ref={fieldRef} collapsable={false}>
      {/* the label sits above the field, small; the field holds only the value */}
      <Text style={[styles.label, { color: focused ? c.ink : c.muted }]} numberOfLines={1}>
        {label}
      </Text>
      <Animated.View style={[styles.field, compact && styles.compactControl, { backgroundColor: fill, borderColor: rim }, shaking]}>
        <View style={styles.valueSlot}>{children(setFocused)}</View>
        {trailing}
      </Animated.View>
      {/* under the field, so a phone-width field never squeezes the value */}
      {error ? (
        <Animated.Text
          entering={FadeIn.duration(200)}
          accessibilityLiveRegion="polite"
          style={[styles.hint, { color: c.error }]}>
          {error}
        </Animated.Text>
      ) : null}
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean;
  /** shown instead of the title once the action worked (e.g. "Welcome back") */
  done?: string;
  loadingLabel?: string;
  disabled?: boolean;
  /** seconds left before the button can be used; while above 0 the title stays put and only the number ticks */
  countdown?: number;
};

// one countdown tick: the new number drops a few points into place; short, so a 1s tick never feels busy
const TICK = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: -5 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.out(Easing.cubic) },
}).duration(180);

/** The black pill: its title, "Checking" with Pip's three LED dots while loading, or the done label */
export function PrimaryButton({ title, onPress, loading = false, done, loadingLabel = 'Checking', disabled = false, countdown }: ButtonProps) {
  const c = useColors();
  const compact = useCompact();
  const label = done ?? (loading ? loadingLabel : title);
  const counting = !done && !loading && countdown !== undefined && countdown > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={counting ? `${label} ${countdown} seconds` : label}
      accessibilityState={{ busy: loading, disabled: disabled || loading }}
      onPress={onPress}
      disabled={disabled || loading || Boolean(done)}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compactControl,
        { backgroundColor: pressed ? c.buttonPressed : c.button, opacity: disabled ? 0.55 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}>
      {/* the label only animates when it changes (Sign in → Checking → done), not when the screen opens */}
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={label} entering={FadeInDown.duration(220)} style={styles.buttonLabel}>
          <Text style={[styles.buttonText, { color: c.buttonText }]}>{label}</Text>
          {loading && !done ? <LoadingDots color={c.buttonText} accessibilityLabel={loadingLabel} /> : null}
          {counting ? (
            <View style={styles.countdown}>
              {/* a fixed slot as wide as "00": the label is centred, so a narrower number (1, or 9 after 10)
                  would otherwise pull "Resend in" sideways */}
              <View>
                <Text aria-hidden style={[styles.buttonText, styles.countdownSlot]}>
                  {'0'.repeat(Math.max(2, String(countdown).length))}
                </Text>
                <LayoutAnimationConfig skipEntering>
                  <Animated.Text
                    key={countdown}
                    entering={TICK}
                    style={[styles.buttonText, styles.countdownDigits, { color: c.buttonText }]}>
                    {countdown}
                  </Animated.Text>
                </LayoutAnimationConfig>
              </View>
              <Text style={[styles.buttonText, { color: c.buttonText }]}>s</Text>
            </View>
          ) : null}
        </Animated.View>
      </LayoutAnimationConfig>
    </Pressable>
  );
}

export function AuthLink({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8}>
      <Text style={[styles.link, { color: c.ink }]}>{children}</Text>
    </Pressable>
  );
}

/** A line of help or status text; `error` makes it red, `success` green */
export function AuthMessage({ children, error = false, success = false }: { children: ReactNode; error?: boolean; success?: boolean }) {
  const c = useColors();
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[styles.message, { color: error ? c.error : success ? c.success : c.muted }]}>
      {children}
    </Text>
  );
}

/** Muted text for a row like "New here? Create account" */
export function AuthText({ children }: { children: ReactNode }) {
  const c = useColors();
  return <Text style={[styles.message, { color: c.muted }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  desktopRow: { flexDirection: 'row', alignItems: 'center', gap: 72, maxWidth: 1080 },
  welcome: { width: 420, gap: 22 },
  welcomeTitle: { fontFamily: FONT.medium, fontSize: 44, lineHeight: 50, letterSpacing: -1.6, marginTop: -6 },
  welcomeRow: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  welcomeDot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  welcomeCopy: { flex: 1, gap: 3 },
  welcomeHeading: { fontFamily: FONT.medium, fontSize: 16 },
  welcomeBody: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 24 },
  pip: { position: 'absolute' },
  card: { borderWidth: 1, borderRadius: 32, borderCurve: 'continuous' },
  caption: { fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { fontFamily: FONT.medium, marginTop: 12 },
  subtitle: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 21, marginTop: 8 },
  content: { gap: 14, marginTop: 26 },
  field: {
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 8,
  },
  label: { fontFamily: FONT.medium, fontSize: 12.5, letterSpacing: 0.1, marginLeft: 4, marginBottom: 6 },
  valueSlot: { flex: 1, height: '100%', justifyContent: 'center' },
  // on the web, the field's rim shows focus; the browser's own outline is switched off
  input: { flex: 1, fontFamily: FONT.regular, fontSize: 17, paddingVertical: 0, ...(Platform.OS === 'web' ? { outlineWidth: 0, outlineColor: 'transparent' } : {}) },
  toggle: { fontFamily: FONT.medium, fontSize: 13 },
  eye: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  hint: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, marginTop: 6, marginLeft: 20 },
  // fields and buttons in short windows (see CompactContext)
  compactControl: { height: 48 },
  button: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginTop: 6, overflow: 'hidden' },
  buttonLabel: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  buttonText: { fontFamily: FONT.medium, fontSize: 17 },
  countdown: { flexDirection: 'row', marginLeft: -5 },
  countdownSlot: { opacity: 0 },
  countdownDigits: { position: 'absolute', left: -8, right: -8, top: 0, textAlign: 'center' },
  link: { fontFamily: FONT.medium, fontSize: 14 },
  message: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
});
