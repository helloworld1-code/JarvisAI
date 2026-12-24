/**
 * Lets the tests run the app's own code (src/) in Node: it finds the app's imports, and puts something small in place of
 * what only exists on a device. Nothing goes to Jarvis's server: a test answers each request itself, in globalThis.jarvis.
 * Import this first, then load the app's code with `await import(…)`.
 */
import { registerHooks } from 'node:module';

const src = new URL('../src/', import.meta.url);
const file = (name) => new URL(name, import.meta.url).href;
const code = (text) => `data:text/javascript,${encodeURIComponent(text)}`;
const STAND_INS = {
  'react-native': code(`
    const listeners = new Set();
    export const Platform = { OS: 'web' };
    export const AppState = {
      currentState: 'active',
      addEventListener: (_, listener) => (listeners.add(listener), { remove: () => listeners.delete(listener) }),
    };
    const appIs = (state) => {
      AppState.currentState = state;
      listeners.forEach((listener) => listener(state));
    };
    export const leaveTheApp = () => appIs('background');
    export const comeBackToTheApp = () => appIs('active');`),
  'expo-audio': file('microphone.mjs'),
  'expo-constants': code('export default {};'),
  '@react-native-async-storage/async-storage': file('device-storage.mjs'),
  '@/lib/auth-client': file('signed-in.mjs'),
  'expo/fetch': code('export const fetch = (...request) => globalThis.streamingFetch(...request);'),
  '@/lib/api': code(`
    export class ApiError extends Error {
      constructor(message, status) { super(message); this.status = status; }
    }
    export const sessionHeaders = async () => ({});
    export const errorMessage = (body, status) => body?.error ?? 'HTTP ' + status;
    export const apiFetch = (...request) => globalThis.jarvis(...request);
    export const apiJson = async (...request) => (await apiFetch(...request)).json();`),
};
globalThis.__DEV__ = false; // as in a release: the app prints no warnings
registerHooks({
  resolve(specifier, context, next) {
    if (STAND_INS[specifier]) return { url: STAND_INS[specifier], shortCircuit: true };
    if (specifier.startsWith('@/')) return next(new URL(`${specifier.slice(2)}.ts`, src).href, context);
    const besideIt = specifier.startsWith('./') && context.parentURL?.startsWith(src.href) && !specifier.endsWith('.ts');
    return next(besideIt ? `${specifier}.ts` : specifier, context);
  },
});
