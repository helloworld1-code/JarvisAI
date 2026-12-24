// The models you can pick: one list for the website and the apps, one for the terminal (cli/lib/models.js)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MODELS } from '../cli/lib/models.js';
import { missingModels } from '../scripts/check-models.mjs';

const { FREE_MODELS } = await import('../src/lib/jarvis-models.ts');

test('the terminal offers the same models as the app, under the same names', () => {
  const inApp = new Map(FREE_MODELS.map((model) => [model.id, model.name]));
  for (const { id, name } of MODELS.filter((model) => model.id)) assert.equal(inApp.get(id), name, id);
});

test('a model that OpenRouter took away is found; Groq’s models aren’t on its list', () => {
  const models = [{ id: 'groq:openai/gpt-oss-120b' }, { id: 'a/here:free' }, { id: 'a/gone:free' }];
  assert.deepEqual(missingModels(models, ['a/here:free', 'a/gone']), ['a/gone:free']);
});
