import type { ReactNode } from 'react';

/**
 * The page's title for the browser tab (page-head.web.tsx). Phones have no tab, so nothing is shown there. It isn't
 * expo-router's Head on purpose: on an iPhone that one sets up Handoff, and without an address for it the app covers
 * its first screen with a message for developers.
 */
export default function PageHead(_props: { children: ReactNode }) {
  return null;
}
