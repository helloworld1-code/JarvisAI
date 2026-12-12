import { RotateCcw } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { FONT, usePipColors } from '@/theme/pip';

type VoiceStateLabelProps = {
  /** "Listening…", "Thinking…", "Connection lost" … */
  label: string;
  /** a quieter line under it: what a tap does now */
  hint?: string;
  error?: boolean;
  /** shown as a Retry button (errors only) */
  onRetry?: () => void;
};

/** The words under Pip saying what voice mode is doing; screen readers hear each change (polite live region) */
export function VoiceStateLabel({ label, hint, error = false, onRetry }: VoiceStateLabelProps) {
  const c = usePipColors();
  return (
    <View style={styles.wrap}>
      <Text aria-live="polite" style={[styles.label, { color: error ? c.error : c.ink }]}>
        {label}
      </Text>
      {hint ? <Text style={[styles.hint, { color: c.muted }]}>{hint}</Text> : null}
      {onRetry ? <Button label="Retry" icon={RotateCcw} size="md" onPress={onRetry} style={styles.retry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 4 },
  label: { fontFamily: FONT.medium, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  hint: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  retry: { marginTop: 8 },
});
