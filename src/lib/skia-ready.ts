import { Platform } from 'react-native';

let ready: Promise<void> | null = null;

/**
 * Resolves once Skia can draw. On phones it is built in; on the web its WebAssembly engine (public/canvaskit.wasm,
 * about 8 MB) is fetched the first time Pip is shown, instead of holding up the whole app.
 */
export function skiaReady(): Promise<void> {
  if (Platform.OS !== 'web') return Promise.resolve();
  if (!ready) {
    ready = import('@shopify/react-native-skia/lib/module/web')
      .then(({ LoadSkiaWeb }) => LoadSkiaWeb({ locateFile: (file: string) => `/${file}` }))
      .catch((error) => {
        ready = null;
        throw error;
      });
  }
  return ready;
}
