import type { DocumentPickerAsset } from 'expo-document-picker';

export async function readPickedTextFile(asset: DocumentPickerAsset) {
  if (asset.file) return asset.file.text();
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error('Jarvis could not read that file.');
  return response.text();
}
