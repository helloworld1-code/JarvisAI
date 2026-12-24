// Page titles are for browser tabs. On an iPhone, expo-router's Head sets up Handoff instead, and without an address
// for it the app covers its first screen with a message for developers. So only the web file may use it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const SRC = new URL('../src/', import.meta.url);
const users = readdirSync(SRC, { recursive: true })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.(ts|tsx)$/.test(file))
  .filter((file) => /from\s+['"]expo-router\/head['"]/.test(readFileSync(new URL(file, SRC), 'utf8')));

test("only the website uses expo-router's Head", () => {
  assert.deepEqual(users, ['components/page-head.web.tsx']);
});
