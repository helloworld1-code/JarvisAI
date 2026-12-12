import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { AssistantMarkdown } from '@/components/assistant-markdown';
import type { CitedSource, ResearchRun, RunStepStatus } from '@/lib/jarvis-chat';
import { FONT, usePipColors } from '@/theme/pip';

/** Whether you opened or closed a run's card, so the choice holds when the chat list draws it again */
const chosen = new Map<string, boolean>();

const STATUS_WORDS: Record<RunStepStatus, string> = {
  queued: 'Not started',
  active: 'In progress',
  done: 'Done',
  failed: 'Failed',
  blocked: 'Blocked',
  cancelled: 'Cancelled',
};
/** Statuses spelled out next to the step, not only shown by its mark */
const SPELLED_OUT = new Set<RunStepStatus>(['failed', 'blocked', 'cancelled']);

// a Reanimated CSS animation on the UI thread: the step being worked on glows softly
const PULSE = { from: { opacity: 0.3 }, to: { opacity: 1 } };

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

/** The card's one line: "Step 2 of 3 · Check Philippine sources" while it runs, "3 of 3 completed" when it's done */
export function runSummary(run: ResearchRun) {
  const total = run.steps.length;
  const done = run.steps.filter((step) => step.status === 'done').length;
  if (run.status === 'running') {
    const active = run.steps.findIndex((step) => step.status === 'active');
    if (active >= 0) return `Step ${active + 1} of ${total} · ${run.steps[active]!.title}`;
    if (run.steps.every((step) => step.status !== 'queued')) return `${done} of ${total} completed · Writing the answer`;
    return `${total} steps planned`;
  }
  const failed = run.steps.filter((step) => step.status === 'failed').length;
  return [`${done} of ${total} completed`, failed ? `${failed} failed` : '', run.status === 'stopped' ? 'Stopped' : ''].filter(Boolean).join(' · ');
}

/**
 * A research reply as one text for Copy: each step's update under its step ("Step 1 · Find the declaration"), then the
 * answer (as Markdown; Copy turns it into plain text)
 */
export function researchReplyText(run: ResearchRun, answer: string) {
  const updates = run.updates.map((update) => {
    const index = run.steps.findIndex((step) => step.id === update.stepId);
    return index >= 0 ? `**Step ${index + 1} · ${run.steps[index]!.title}**\n\n${update.text}` : update.text;
  });
  return [...updates, answer].filter((part) => part.trim()).join('\n\n');
}

/**
 * A research run: its plan as a checklist (queued ○, the step in progress glowing, done ✓, and failed, blocked or
 * cancelled spelled out), then the short update written after each step, in order. The checklist folds away into its
 * one-line summary; it starts open while the run is going and folded once it's done.
 */
export function PlanCard({
  run,
  sources,
  dark,
  reduceMotion,
}: {
  run: ResearchRun;
  /** the reply's sources, for the citations in the updates */
  sources?: CitedSource[];
  dark: boolean;
  reduceMotion: boolean;
}) {
  const c = usePipColors();
  const [open, setOpen] = useState(() => chosen.get(run.id) ?? run.status === 'running');
  const toggle = () => {
    chosen.set(run.id, !open);
    setOpen(!open);
  };
  const summary = runSummary(run);
  const total = run.steps.length;

  return (
    <View style={styles.wrap}>
      <View style={[styles.card, { borderColor: c.rim, backgroundColor: c.card }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`Research plan: ${summary}. ${open ? 'Hide' : 'Show'} the steps`}
          onPress={toggle}
          style={(state) => [styles.header, hovered(state) && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
          <Text style={[styles.title, { color: c.ink }]}>Research plan</Text>
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[styles.summary, { color: c.muted }]}>
            {summary}
          </Text>
          <Chevron open={open} color={c.muted} />
        </Pressable>
        {open ? (
          <View style={styles.steps}>
            {run.steps.map((step, index) => (
              <View
                key={step.id}
                accessible
                accessibilityLabel={`Step ${index + 1} of ${total}: ${step.title}. ${STATUS_WORDS[step.status]}${step.reason ? `. ${step.reason}` : ''}`}
                style={styles.step}>
                <StepMark status={step.status} reduceMotion={reduceMotion} />
                <View style={styles.stepText}>
                  <Text style={[styles.stepTitle, { color: step.status === 'queued' ? c.muted : c.ink }]}>{step.title}</Text>
                  {SPELLED_OUT.has(step.status) ? (
                    <Text style={[styles.stepNote, { color: step.status === 'failed' ? c.error : c.muted }]}>
                      {step.reason ? `${STATUS_WORDS[step.status]} · ${step.reason}` : STATUS_WORDS[step.status]}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      {run.updates.map((update) => {
        const index = run.steps.findIndex((step) => step.id === update.stepId);
        return (
          <View key={update.id} style={styles.update}>
            {index >= 0 ? (
              <Text numberOfLines={1} style={[styles.updateLabel, { color: c.faint }]}>
                {`Step ${index + 1} · ${run.steps[index]!.title}`}
              </Text>
            ) : null}
            <AssistantMarkdown content={update.text} sources={sources} dark={dark} textColor={c.ink} accent={c.ink} border={c.rim} />
          </View>
        );
      })}
    </View>
  );
}

function StepMark({ status, reduceMotion }: { status: RunStepStatus; reduceMotion: boolean }) {
  const c = usePipColors();
  if (status === 'done') {
    return (
      <View style={[styles.mark, { backgroundColor: c.ink, borderColor: c.ink }]}>
        <Svg width={10} height={10} viewBox="0 0 24 24">
          <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={c.card} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </View>
    );
  }
  if (status === 'active') {
    return (
      <View style={[styles.mark, { borderColor: c.ink }]}>
        <Animated.View
          style={[
            styles.glow,
            { backgroundColor: c.ink },
            reduceMotion
              ? null
              : {
                  animationName: PULSE,
                  animationDuration: '800ms',
                  animationDirection: 'alternate',
                  animationTimingFunction: 'ease-in-out',
                  animationIterationCount: 'infinite',
                },
          ]}
        />
      </View>
    );
  }
  if (status === 'queued') return <View style={[styles.mark, { borderColor: c.faint }]} />;
  // failed, blocked or cancelled: a dash (the word is written next to it)
  return (
    <View style={[styles.mark, { borderColor: c.muted }]}>
      <View style={[styles.dash, { backgroundColor: c.muted }]} />
    </View>
  );
}

function Chevron({ open, color }: { open: boolean; color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
      <Path d="M6 9l6 6 6-6" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden', maxWidth: 640 },
  // "Research plan" on the left, where it stands ("Step 2 of 4 · …") after it
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14, paddingVertical: 10 },
  title: { fontFamily: FONT.semibold, fontSize: 14 },
  summary: { flex: 1, fontFamily: FONT.regular, fontSize: 13 },
  steps: { paddingHorizontal: 14, paddingBottom: 8 },
  // 32-point rows
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 32, paddingVertical: 6 },
  mark: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  glow: { width: 6, height: 6, borderRadius: 3 },
  dash: { width: 7, height: 1.5, borderRadius: 1 },
  stepText: { flex: 1, gap: 2 },
  stepTitle: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
  stepNote: { fontFamily: FONT.regular, fontSize: 12.5, lineHeight: 17 },
  update: { gap: 2 },
  updateLabel: { fontFamily: FONT.medium, fontSize: 12 },
  pressed: { opacity: 0.75 },
});
