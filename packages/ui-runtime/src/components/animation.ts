import type { ClientAction } from '../core/client-action';
import type { FlexSize } from './layout';

/** Frames arranged left to right in a single row of a resource-pack texture. */
export interface FlipbookOptions {
  readonly frameSize: readonly [number, number];
  readonly frameCount: number;
  readonly fps: number;
  readonly reversible?: boolean;
}

/** Play an Aseprite Array export using its resource-pack metadata. */
export interface AsepriteOptions {
  readonly frameSize: readonly [number, number];
  /** Repeat playback. Defaults to true. */
  readonly loop?: boolean;
}

export type AsepriteAnimation = AsepriteOptions & { readonly kind: 'aseprite' };
export const animationEasingFamilies = ['quad', 'cubic', 'quart', 'quint', 'sine', 'expo', 'circ', 'back', 'elastic', 'bounce'] as const;
export type AnimationEasing = 'linear' | 'spring' | `${'in' | 'out' | 'in_out'}_${typeof animationEasingFamilies[number]}`;
export type AnimationVector<T extends FlexSize = number> = readonly [T, T];
export type AnimationColor = readonly [number, number, number];
export type AnimationEndpoint = number | AnimationVector<FlexSize> | AnimationColor;
declare const imageFrame: unique symbol;
export type AnimationFrame = { readonly [imageFrame]: true };

interface TimingOptions<T extends AnimationEndpoint> {
  readonly from: T;
  readonly to: T;
  readonly duration: number;
  readonly easing?: AnimationEasing;
  /** Return to `from` over a second leg of the same duration. */
  readonly reversible?: boolean;
}

export type AnimationStep = ({ readonly kind: 'timing' } & TimingOptions<AnimationEndpoint>)
  | ({ readonly kind: 'flipbook' } & FlipbookOptions)
  | { readonly kind: 'wait'; readonly duration: number }
  | { readonly kind: 'sequence'; readonly children: readonly AnimationStep[] };

export type AnimationTrigger = { readonly kind: 'mount' }
  | { readonly kind: 'press'; readonly target: string }
  | { readonly kind: 'change'; readonly target: string; readonly value: boolean }
  | { readonly kind: 'routeEnter' | 'routeLeave'; readonly route: string };

interface AnimationInput { readonly kind: 'value'; readonly target: string }

/** Playback for an entire clip. Range maps a slider's value to the clip timeline. */
export type AnimationPlayback = { readonly autoplay?: boolean; readonly loop?: boolean;
  readonly on?: AnimationTrigger; readonly resetOn?: AnimationTrigger; }
  | { readonly from: AnimationInput; readonly range: readonly [number, number] };

declare const trackValue: unique symbol;
export interface AnimationTrack<T extends AnimationEndpoint | AnimationFrame> {
  readonly kind: 'animation-track';
  readonly step: AnimationStep;
  readonly playback?: AnimationPlayback;
  readonly [trackValue]?: T;
}

const clipPlayback: unique symbol = Symbol('clipPlayback');

/** Tracks with a shared playback driver. Attach the tracks directly to control props. */
export interface AnimationClip {
  readonly [clipPlayback]: AnimationPlayback;
}

/** A playback command addressed to a clip. */
export interface AnimationCommand {
  readonly kind: 'play' | 'reset';
  readonly playback: AnimationPlayback;
}

type Track = AnimationTrack<AnimationEndpoint | AnimationFrame>;
type Wait = Extract<AnimationStep, { kind: 'wait' }>;

export function isAnimationTrack(value: unknown): value is Track {
  return typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'animation-track';
}

function clip<T extends Readonly<Record<string, Track>>>(tracks: T, options: AnimationPlayback = {}): AnimationClip & T {
  const playback = { ...options };
  const grouped = { ...tracks };

  for (const key in grouped) { grouped[key] = { ...grouped[key], playback }; }

  return { ...grouped, [clipPlayback]: playback };
}

function timing(options: TimingOptions<number>): AnimationTrack<number>;
function timing(options: TimingOptions<AnimationVector>): AnimationTrack<AnimationVector>;
function timing(options: TimingOptions<AnimationVector<FlexSize>>): AnimationTrack<AnimationVector<FlexSize>>;
function timing(options: TimingOptions<AnimationColor>): AnimationTrack<AnimationColor>;

function timing(options: TimingOptions<AnimationEndpoint>): AnimationTrack<AnimationEndpoint> {
  return { kind: 'animation-track', step: { ...options, kind: 'timing' } };
}

function wait(duration: number): Wait {
  return { kind: 'wait', duration };
}

function delay<T extends AnimationEndpoint | AnimationFrame>(duration: number, track: AnimationTrack<T>): AnimationTrack<T> {
  return { ...track, step: { kind: 'sequence', children: [wait(duration), track.step] } };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || min > max) {
    throw new RangeError('Animation.clamp requires a finite value and finite bounds in ascending order.');
  }

  return Math.min(max, Math.max(min, value));
}

function sequence<T extends AnimationEndpoint | AnimationFrame>(
  first: AnimationTrack<T> | Wait, ...rest: readonly (AnimationTrack<T> | Wait)[]
): AnimationTrack<T> {
  return { kind: 'animation-track', step: { kind: 'sequence',
    children: [first, ...rest].map(step => step.kind === 'wait' ? step : step.step),
  } };
}

/** Declare client-side animation data for a compiled screen. Durations are in seconds. */
export const Animation = {
  clip,
  timing,
  /** Hold the first pose for this many seconds before playing the track. */
  delay,
  /** Clamp a numeric input to inclusive bounds before declaring a track. */
  clamp,
  /** Play one sheet through. A looping clip repeats from the beginning. */
  flipbook: (options: FlipbookOptions): AnimationTrack<AnimationFrame> =>
    ({ kind: 'animation-track', step: { ...options, kind: 'flipbook' } }),
  /** Play the image's companion Aseprite JSON export. */
  aseprite: (options: AsepriteOptions): AsepriteAnimation => ({ ...options, kind: 'aseprite' }),
  wait,
  sequence,
  mount: (): AnimationTrigger => ({ kind: 'mount' }),
  /** Observe a named press alongside its local action or native form submission. */
  press: (target: string): AnimationTrigger => ({ kind: 'press', target }),
  change: (target: string, value: boolean): AnimationTrigger => ({ kind: 'change', target, value }),
  routeEnter: (route: string): AnimationTrigger => ({ kind: 'routeEnter', route }),
  routeLeave: (route: string): AnimationTrigger => ({ kind: 'routeLeave', route }),
  value: (target: string): AnimationInput => ({ kind: 'value', target }),
  play: (clip: AnimationClip): ClientAction => ({ type: 'animation', command: { kind: 'play', playback: clip[clipPlayback] } }),
  reset: (clip: AnimationClip): ClientAction => ({ type: 'animation', command: { kind: 'reset', playback: clip[clipPlayback] } }),
};
