import type { FlexStyle } from '@bedrock-core/flexbox';
import type { Anchor, Control, Measure } from './jsonui';

/** Geometry that must stay relative until Bedrock lays out its parent. */
export interface NativeLayout extends Pick<Control, 'min_size' | 'max_size'> {
  size?: [Measure, Measure];
  offset?: [Measure, Measure];
  anchor?: Anchor;
}

/** Preserve one-sided size constraints when the client grows a box. */
export function nativeLimits(style: FlexStyle): Pick<Control, 'min_size' | 'max_size'> {
  return {
    ...style.minWidth === undefined && style.minHeight === undefined ? {} : { min_size: [style.minWidth ?? 0, style.minHeight ?? 0] },
    ...style.maxWidth === undefined && style.maxHeight === undefined ? {} : { max_size: [style.maxWidth ?? 'default', style.maxHeight ?? 'default'] },
  };
}

export const percent = (value: unknown): value is `${number}%` =>
  typeof value === 'string' && /^\d+(?:\.\d+)?%$/.test(value);

/** Keep the relative and pixel parts separate until the client knows the parent size. */
export function relativeMeasure(rate: number, pixels: number): Measure {
  const percentage = Number((rate * 100).toFixed(5));

  if (!percentage) { return pixels; }

  const delta = Number(pixels.toFixed(5));

  return delta === 0 ? `${percentage}%` : `${percentage}% ${delta < 0 ? '-' : '+'} ${Math.abs(delta)}px`;
}
