import type { ReactNode } from 'react';
import { Modal } from 'react-native';

/** What a dialog is drawn in, over everything else on the screen (iOS has its own: dialog-window.ios.tsx) */
export function DialogWindow({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      {children}
    </Modal>
  );
}
