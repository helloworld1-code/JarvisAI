/**
 * Resolves once Skia can draw. On phones Skia is built in, so it is ready at once. The web version
 * (skia-ready.web.ts) loads Skia's WebAssembly engine; keeping it in its own file keeps that browser-only code
 * (it imports Node's "fs") out of the Android and iOS bundles.
 */
export function skiaReady(): Promise<void> {
  return Promise.resolve();
}
