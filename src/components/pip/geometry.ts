/**
 * Pip's placement numbers, kept apart from the Skia drawing so screens can lay him out without loading Skia
 * (the drawing code loads lazily: on the web, Skia must never run during server rendering).
 */

/** The canvas's extent in Pip's own units (his head is a 200 × 172 box at 0, 0); scaled by `scale` on screen */
export const BOX = { x: -64, y: -104, w: 328, h: 300 };
/** Where the card's top edge sits in Pip units (the card hides everything below it) */
export const CARD_EDGE = 138;
