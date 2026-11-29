import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { apiJson } from '@/lib/api';

// Matches the server's limit on the base64 payload (POST /api/transcribe).
const MAX_RECORDING_BYTES = 4_400_000;

type TranscribeResponse = { text?: unknown; error?: unknown };

async function readRecordingBase64(uri: string) {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    if (blob.size > MAX_RECORDING_BYTES) throw new Error('That recording is too long. Try a shorter message.');
    const buffer = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of buffer) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  const file = new File(uri);
  if (file.size > MAX_RECORDING_BYTES) throw new Error('That recording is too long. Try a shorter message.');
  return file.base64();
}

export async function transcribeRecording(uri: string) {
  const audio = await readRecordingBase64(uri);
  const data = await apiJson<TranscribeResponse>('/api/transcribe', {
    method: 'POST',
    json: { audio, mimeType: Platform.OS === 'web' ? 'audio/webm' : 'audio/m4a' },
  });
  if (typeof data?.error === 'string') throw new Error(data.error);
  return typeof data?.text === 'string' ? data.text.trim() : '';
}
