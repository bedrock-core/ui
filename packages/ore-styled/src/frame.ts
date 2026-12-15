import { theme } from './tokens';

/** Shared dimensions for screens that use the standard frame. */

/** The canvas every screen is baked at, centred on the form. */
export const FRAME = { width: 300, height: 200 } as const;

/** The card's painted border: every region is inset by this much so the border contains it. */
export const PADDING = 1;

/** The bottom edge takes more, where the border is thicker and a scroll track ends. */
export const PADDING_BOTTOM = 4;

/** Header bar: the theme's icon plus its padding. */
export const HEADER_HEIGHT = theme.components.header.iconSize + 2 * theme.components.header.padding;

/**
 * The card below the header, inside its painted border: where a screen's body goes. The sides
 * and the top are one texel of border, the bottom is four, so a body inset equally from this
 * rect reads as equal on all sides.
 */
export const BODY = {
  x: PADDING,
  y: PADDING + HEADER_HEIGHT,
  width: FRAME.width - 2 * PADDING,
  height: FRAME.height - PADDING - HEADER_HEIGHT - PADDING_BOTTOM,
} as const;

/** Space between the header and the regions below it. */
export const HEADER_GAP = 1;
