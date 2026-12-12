import { Mic, MicOff, PhoneOff, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { GlassButton, GlassGroup } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';

type VoiceControlsProps = {
  muted: boolean;
  onToggleMute: () => void;
  onEnd: () => void;
};

/**
 * The bottom control bar, one glass group: a round Mute button (glass; solid ink while muted) and End, the largest,
 * which keeps its solid danger style. In the desktop card, which is glass already, both draw solid.
 */
export function VoiceControls({ muted, onToggleMute, onEnd }: VoiceControlsProps) {
  const c = usePipColors();
  return (
    <GlassGroup spacing={40} style={styles.bar}>
      <Labelled label={muted ? 'Unmute' : 'Mute'}>
        <GlassButton
          accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
          selected={muted}
          size={60}
          solid={muted ? { fill: c.button, border: c.rim } : undefined}
          onPress={onToggleMute}>
          <ControlIcon icon={muted ? MicOff : Mic} size={24} color={muted ? c.buttonText : c.ink} />
        </GlassButton>
      </Labelled>
      <Labelled label="End">
        <GlassButton accessibilityLabel="End voice mode" size={72} solid={{ fill: c.dangerFill, border: c.errorRim }} onPress={onEnd}>
          <ControlIcon icon={PhoneOff} size={26} color={c.error} />
        </GlassButton>
      </Labelled>
    </GlassGroup>
  );
}

function ControlIcon({ icon: Icon, size, color }: { icon: LucideIcon; size: number; color: string }) {
  return <Icon size={size} color={color} strokeWidth={1.75} />;
}

/** A control with its name under it (the name is for sight only: the button carries its own label) */
function Labelled({ label, children }: { label: string; children: ReactNode }) {
  const c = usePipColors();
  return (
    <View style={styles.control}>
      {children}
      <Text aria-hidden style={[styles.label, { color: c.muted }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 40, paddingVertical: 12 },
  control: { alignItems: 'center', gap: 8 },
  label: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 16 },
});
