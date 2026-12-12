import { Gauge } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { formatResetDay, formatTimeLeft, type Usage } from '@/lib/usage';
import { FONT, usePipColors } from '@/theme/pip';

type Window = { used: number; cap: number; resetsAt: Date | null };

const leftShare = (window: Window) => (window.cap > 0 ? Math.max(0, Math.min(1, 1 - window.used / window.cap)) : 0);

/**
 * The usage meter in the account menu: how much of the 5-hour window is left (a thin bar) and when it resets, and the
 * week's share under it when the server reports one. Not a button: it only shows.
 */
export function UsageMeter({
  usage,
}: {
  /** null while loading, 'unavailable' when it can't be read (e.g. offline) */ usage: Usage | 'unavailable' | null;
}) {
  const c = usePipColors();
  const ready = usage && usage !== 'unavailable' ? usage : null;
  const left = ready ? leftShare(ready) : null;
  const detail =
    usage === null
      ? 'Checking…'
      : !ready
        ? 'Usage isn’t available right now'
        : ready.resetsAt
          ? `${Math.round((left ?? 0) * 100)}% left · Resets in ${formatTimeLeft(ready.resetsAt)}`
          : `${Math.round((left ?? 1) * 100)}% left · Resets every 5 hours`;
  const week = ready?.week ?? null;
  const weekDetail = week
    ? `This week: ${Math.round(leftShare(week) * 100)}% left${week.resetsAt ? ` · Resets ${formatResetDay(week.resetsAt)}` : ''}`
    : null;
  const percent = Math.round((left ?? 1) * 100);

  return (
    <View style={styles.wrap} accessible aria-label={`Usage. ${detail}${weekDetail ? `. ${weekDetail}` : ''}`}>
      <View style={styles.head}>
        <Gauge size={18} color={c.ink} strokeWidth={1.75} />
        <Text style={[styles.label, { color: c.ink }]}>Usage</Text>
      </View>
      <View style={styles.body}>
        <View
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={ready ? percent : undefined}
          style={[styles.track, { backgroundColor: c.field }]}>
          <View style={[styles.fill, { backgroundColor: c.ink, width: `${percent}%` }]} />
        </View>
        <Text style={[styles.detail, { color: c.muted }]}>{detail}</Text>
        {weekDetail ? <Text style={[styles.detail, { color: c.muted }]}>{weekDetail}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 19 },
  // lined up under the label (18-point icon + 12 gap)
  body: { paddingLeft: 30, gap: 5 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  detail: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
});
