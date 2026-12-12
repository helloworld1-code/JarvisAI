import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fetchUsage, formatResetDay, formatTimeLeft, leftOf, type Usage, type UsageWindow } from '@/lib/usage';
import { FONT, usePipColors } from '@/theme/pip';

import { SettingsBlock, SettingsSection } from './settings-section';

/** Usage → how much of the 5-hour budget (and the week's, when the server reports one) is left, refreshed every 10 seconds */
export function UsageSetting() {
  const [usage, setUsage] = useState<Usage | 'unavailable' | null>(null);
  useEffect(() => {
    let active = true;
    const load = () => void fetchUsage().then((result) => active && setUsage(result ?? 'unavailable'));
    load();
    const timer = setInterval(load, 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const ready = usage && usage !== 'unavailable' ? usage : null;

  return (
    <SettingsSection title="Usage" description="Chat, Code and voice share one budget.">
      <Meter
        label="Left in this window"
        window={ready}
        loading={usage === null}
        detail={
          usage === 'unavailable'
            ? 'Usage isn’t available right now.'
            : ready?.resetsAt
              ? `Resets in ${formatTimeLeft(ready.resetsAt)}.`
              : 'The budget resets 5 hours after your first message.'
        }
      />
      {ready?.week ? (
        <Meter
          label="Left this week"
          window={ready.week}
          loading={false}
          detail={ready.week.resetsAt ? `Resets ${formatResetDay(ready.week.resetsAt)}.` : 'The week starts with your first message.'}
        />
      ) : null}
    </SettingsSection>
  );
}

function Meter({ label, window, loading, detail }: { label: string; window: UsageWindow | null; loading: boolean; detail: string }) {
  const c = usePipColors();
  const left = window ? leftOf(window) : null;
  // empty while loading or unavailable, never a misleading full bar
  const percent = left === null ? 0 : Math.round(left * 100);
  return (
    <SettingsBlock>
      <View style={styles.head}>
        <Text style={[styles.label, { color: c.ink }]}>{label}</Text>
        <Text style={[styles.value, { color: c.muted }]}>{left === null ? (loading ? '…' : '—') : `${percent}%`}</Text>
      </View>
      <View
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={left === null ? undefined : percent}
        aria-valuetext={left === null ? (loading ? 'Loading' : 'Unavailable') : `${percent}% left`}
        style={[styles.track, { backgroundColor: c.field, borderColor: c.fieldRim }]}>
        <View style={[styles.fill, { width: `${percent}%`, backgroundColor: percent <= 10 ? c.error : c.ink }]} />
      </View>
      <Text style={[styles.detail, { color: c.muted }]}>{detail}</Text>
    </SettingsBlock>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { fontFamily: FONT.medium, fontSize: 15, lineHeight: 20 },
  value: { fontFamily: FONT.medium, fontSize: 13, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, borderWidth: 1, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  detail: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
});
