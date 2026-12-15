import type { FlexSize } from './layout';
import type { AnimationEasing } from './animation';

export type SlideDirection = 'left' | 'right' | 'up' | 'down';
export type ScreenMotion = { readonly kind: 'fade' }
  | { readonly kind: 'slide'; readonly direction: SlideDirection; readonly distance: FlexSize };
export type TransitionAction = ScreenMotion | { readonly kind: 'resize'; readonly sizes: readonly [string, string] };

export interface ScreenTransitions {
  readonly initial?: string;
  readonly sizes?: Readonly<Record<string, readonly [FlexSize, FlexSize]>>;
  readonly enter?: ScreenMotion;
  readonly exit?: ScreenMotion;
  readonly actions?: Readonly<Record<string, TransitionAction>>;
  /** Limit the incoming actions for screens that only receive some destinations. */
  readonly arrivals?: readonly string[];
  readonly duration?: number;
  readonly easing?: AnimationEasing;
}

/** One presentation. The selection is never added to navigation history. */
export interface TransitionSelection {
  readonly size?: string;
  readonly enter?: string;
}

export const Transition = {
  fade: (): ScreenMotion => ({ kind: 'fade' }),
  slide: (direction: SlideDirection, distance: FlexSize = '25%'): ScreenMotion => ({ kind: 'slide', direction, distance }),
  resize: (from: string, to: string): TransitionAction => ({ kind: 'resize', sizes: [from, to] }),
} as const;

export interface TransitionRoutes {
  readonly initial: string;
  readonly sizes: readonly string[];
  readonly arrivals: readonly string[];
  readonly actions: readonly string[];
}

export function transitionRoutes(config: ScreenTransitions): TransitionRoutes {
  const actions = Object.keys(config.actions ?? {});

  return { initial: config.initial ?? 'full', sizes: Object.keys(config.sizes ?? { full: [] }),
    actions, arrivals: config.arrivals ?? actions };
}

export function transitionTitle(title: string, selection: TransitionSelection, routes?: TransitionRoutes): string {
  const size = selection.size ?? routes?.initial ?? 'full';
  const enter = selection.enter;

  if (routes && (!routes.sizes.includes(size) || (enter !== undefined && !routes.arrivals.includes(enter)))) {
    throw new Error('Unknown screen transition or size for ' + title);
  }

  if (enter === undefined && size === (routes?.initial ?? 'full')) { return title; }

  return title + '__window_' + (enter === undefined ? '' : enter + '_') + size;
}

// A formatting-only suffix keeps a factory row's action next to its collection tag.
export function transitionTag(index: number): string {
  if (index < 0) { throw new Error('The List row transition is missing from the screen actions.'); }

  return Array.from(index.toString(16), digit => '§' + digit).join('') + '§r';
}
