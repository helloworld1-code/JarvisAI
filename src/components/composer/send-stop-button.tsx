import { ArrowUp, Square } from 'lucide-react-native';

import { GlassProminentButton } from '@/components/glass';
import { usePipColors } from '@/theme/pip';

/**
 * The round button at the bottom right of the message box: Send (an arrow, greyed out until there is something to
 * send) that becomes Stop (a square) while Jarvis replies. 34 points on a computer, 40 on a phone. It is the message
 * box's one prominent control; on the box's glass it draws as a solid ink circle (never glass on glass).
 */
export function SendStopButton({
  sending,
  canSend,
  disabledReason,
  size,
  onSend,
  onStop,
}: {
  sending: boolean;
  canSend: boolean;
  /** why Send is greyed out: the tooltip ("Type a message") */
  disabledReason: string;
  size: 34 | 40;
  onSend: () => void;
  onStop: () => void;
}) {
  const c = usePipColors();
  const active = sending || canSend;
  return (
    <GlassProminentButton
      accessibilityLabel={sending ? 'Stop reply' : 'Send message'}
      tooltip={sending ? 'Stop' : canSend ? 'Send' : disabledReason}
      size={size}
      disabled={!active}
      hitSlop={(44 - size) / 2}
      onPress={sending ? onStop : onSend}>
      {sending ? (
        <Square size={14} color={c.buttonText} fill={c.buttonText} strokeWidth={1.75} />
      ) : (
        <ArrowUp size={18} color={active ? c.buttonText : c.faint} strokeWidth={2} />
      )}
    </GlassProminentButton>
  );
}
