/** Runs one of the app's hooks (src/hooks/) in React itself, on a page that draws nothing. Import app-code.mjs first. */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.window ??= { HTMLIFrameElement: class {} }; // React looks for these in a browser
const nothing = () => {};
const page = { nodeType: 9, addEventListener: nothing };

/** Long enough for React, and for requests that are answered at once: turns of work, so a busy computer gets them all too */
export async function settle() {
  for (let turn = 0; turn < 12; turn++) await new Promise((resolve) => setTimeout(resolve, 2));
}

/** `now()` is what the hook returned last, and `leave()` takes its screen away */
export async function openScreen(hook) {
  let value;
  const Screen = () => {
    value = hook();
    return null;
  };
  const box = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: page };
  const root = createRoot({ ...box, addEventListener: nothing });
  root.render(createElement(Screen));
  await settle();
  return {
    now: () => value,
    async leave() {
      root.unmount();
      await settle();
    },
  };
}
