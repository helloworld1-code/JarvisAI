// Finds models in the app's list that OpenRouter no longer offers for free: node scripts/check-models.mjs
// (src/lib/jarvis-models.ts; tests/models.test.mjs holds the terminal's list to it). Groq's list needs a key, so its three
// models aren't checked here.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

/** The models of `models` that aren't among OpenRouter's ids */
export function missingModels(models, openRouterIds) {
  const offered = new Set(openRouterIds);
  return models.map((model) => model.id).filter((id) => !id.startsWith('groq:') && !offered.has(id));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const source = await readFile(new URL('../src/lib/jarvis-models.ts', import.meta.url), 'utf8');
  const models = [...source.matchAll(/\{ id: '([^']+)'/g)].map(([, id]) => ({ id }));
  if (models.length < 5) throw new Error('The model list in src/lib/jarvis-models.ts wasn’t found.');
  const response = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`OpenRouter answered ${response.status}`);
  const { data } = await response.json();
  const missing = missingModels(models, data.map((model) => model.id));
  if (missing.length) {
    console.error(`OpenRouter no longer offers: ${missing.join(', ')}\nReplace them in src/lib/jarvis-models.ts and cli/lib/models.js.`);
    process.exit(1);
  }
  console.log(`All ${models.length} models are there (Groq’s aren’t checked).`);
}
