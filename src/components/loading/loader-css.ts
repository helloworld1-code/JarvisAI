import { APPEAR_CURVE, APPEAR_MS, DIM, DOTS, FADE_CURVE, GLOW_LOW, GLOW_MS, STEP_MS, TURN_MS } from './pip-loader-shape';

const bezier = (curve: readonly number[]) => `cubic-bezier(${curve.join(', ')})`;

/**
 * The web loaders' animations (pip-loader.web.tsx, loading-dots.web.tsx), keyed to their data-pip attributes. This CSS
 * goes in every page's head (app/+html.tsx), so the loader in the page the server sends moves before any script runs.
 * (Expo writes react-native-web's own stylesheet into that page before the app's files load, so animation styles from
 * StyleSheet.create would be missing from it.)
 */
export const LOADER_CSS = `
@keyframes pip-appear { from { opacity: 0; } to { opacity: 1; } }
@keyframes pip-glow { 0%, 100% { opacity: 1; } 50% { opacity: ${GLOW_LOW}; } }
@keyframes pip-chase { from { opacity: 1; } to { opacity: ${DIM}; } }
@keyframes pip-wave { 0%, 60%, 100% { opacity: ${DOTS.dim}; } 30% { opacity: 1; } }
[data-pip="loader"] { animation: pip-appear ${APPEAR_MS}ms ${bezier(APPEAR_CURVE)} both; }
[data-pip="ball"] { animation: pip-glow ${GLOW_MS}ms ease-in-out infinite; }
[data-pip^="dot-"] { animation: pip-chase ${TURN_MS}ms ${bezier(FADE_CURVE)} infinite; }
${Array.from({ length: 8 }, (_, step) => `[data-pip="dot-${step}"] { animation-delay: ${step * STEP_MS}ms; }`).join('\n')}
[data-pip^="wave-"] { animation: pip-wave ${DOTS.waveMs}ms ease-in-out infinite; }
[data-pip="wave-1"] { animation-delay: ${DOTS.stepMs}ms; }
[data-pip="wave-2"] { animation-delay: ${DOTS.stepMs * 2}ms; }
`;
