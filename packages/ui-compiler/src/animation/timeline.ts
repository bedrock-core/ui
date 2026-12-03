import type { AnimationEasing, FlipbookOptions } from '@bedrock-core/ui-runtime';
import { ContainerScreenError, type AnimationEndpoint, type AnimationStep } from '@bedrock-core/ui-runtime/compile';
import { easingOf } from './easing';
import { flipbookFrame, validFlipbook } from './flipbook';

export type Property = 'alpha' | 'offset' | 'size' | 'color' | 'uv' | 'clip';
export type Endpoint = AnimationEndpoint;
export interface Attachment {
  readonly target: string;
  readonly prop: Property | 'frame';
  readonly step: AnimationStep;
}

export interface Segment {
  readonly at: number;
  /** Time for the forward leg, in seconds. */
  readonly duration: number;
  readonly from: Endpoint;
  readonly to: Endpoint;
  readonly easing: AnimationEasing;
  readonly reversible?: boolean;
  readonly flipbook?: FlipbookOptions;
}

export interface Track {
  readonly target: string;
  readonly property: Property;
  readonly segments: Segment[];
}

export interface Timeline {
  readonly duration: number;
  readonly tracks: ReadonlyMap<string, Track[]>;
}

export function animationError(message: string): never {
  throw new ContainerScreenError(`Animation: ${message}`);
}

const unit = (value: unknown): boolean => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
const vector = (value: unknown, dimensions: number): value is readonly number[] =>
  Array.isArray(value) && value.length === dimensions && value.every(Number.isFinite);

export function validEndpoint(prop: Property, value: unknown): value is Endpoint {
  switch (prop) {
    case 'alpha': case 'clip': return unit(value);
    case 'color': return vector(value, 3) && value.every(unit);
    case 'size': return vector(value, 2) && value.every(component => component >= 0);
    case 'offset': case 'uv': return vector(value, 2);
  }
}

export const segmentDuration = (segment: Segment): number => segment.duration * (segment.reversible === true ? 2 : 1);

export function timelineOf(attachments: readonly Attachment[]): Timeline {
  const tracks = new Map<string, Track[]>();
  let duration = 0;

  for (const { target, prop, step } of attachments) {
    const property = prop === 'frame' ? 'uv' : prop;
    const track: Track = { target, property, segments: [] };

    const add = (segment: Segment): number => {
      const previous = track.segments[0]?.flipbook?.frameSize;

      if (previous !== undefined && segment.flipbook?.frameSize.some((size, axis) => size !== previous[axis]) === true) {
        animationError(`flipbooks for ${target} must use the same frame size.`);
      }

      track.segments.push(segment);

      return segmentDuration(segment);
    };

    const walk = (part: AnimationStep, at: number): number => {
      switch (part.kind) {
        case 'sequence': return part.children.reduce((total, child) => total + walk(child, at + total), 0);
        case 'wait':
          if (!Number.isFinite(part.duration) || part.duration < 0) { animationError('wait requires a nonnegative duration.'); }

          return part.duration;

        case 'flipbook': {
          if (prop !== 'frame') { return animationError(`flipbook requires the frame prop on ${target}.`); }

          if (!validFlipbook(part)) { animationError(`flipbook for ${target} requires positive integer frame dimensions, frame count and FPS.`); }

          const time = part.frameCount / part.fps;

          return add({ at, duration: time, from: [0, 0], to: flipbookFrame(part, time), easing: 'linear',
            reversible: part.reversible, flipbook: part });
        }

        case 'timing': {
          const easing = part.easing ?? 'linear';

          if (prop === 'frame' || !Number.isFinite(part.duration) || part.duration <= 0
            || !validEndpoint(property, part.from) || !validEndpoint(property, part.to)) {
            return animationError(`invalid timing track for ${target}.${prop}.`);
          }

          if (easingOf(easing) === undefined) { return animationError(`unknown easing "${String(easing)}" for ${target}.${prop}.`); }

          return add({ at, duration: part.duration, from: part.from, to: part.to, easing,
            reversible: part.reversible });
        }
      }
    };

    const length = walk(step, 0);

    if (!Number.isFinite(length) || track.segments.length === 0) {
      animationError(`${target}.${prop} must include a finite timing or flipbook track.`);
    }

    const targetTracks = tracks.get(target) ?? [];

    targetTracks.push(track);
    tracks.set(target, targetTracks);
    duration = Math.max(duration, length);
  }

  return { duration, tracks };
}

export function sample(track: Track, time: number): Endpoint {
  let value = track.segments[0].from;

  for (const step of track.segments) {
    if (time < step.at) { break; }

    const active = time - step.at;
    const total = segmentDuration(step);

    if (active >= total) {
      value = step.reversible === true ? step.from : step.to;
      continue;
    }

    const forward = step.reversible === true ? Math.min(active, total - active) : active;

    if (step.flipbook !== undefined) { return flipbookFrame(step.flipbook, forward); }

    const fraction = easingOf(step.easing)!.sample(forward / step.duration);

    const lerp = (from: number, to: number): number => {
      const result = from + (to - from) * fraction;

      switch (track.property) {
        case 'alpha': case 'color': case 'clip': return Math.max(0, Math.min(1, result));
        case 'size': return Math.max(0, result);
        default: return result;
      }
    };

    const { from, to } = step;

    if (typeof from === 'number' && typeof to === 'number') { return lerp(from, to); }

    if (typeof from !== 'number' && typeof to !== 'number') {
      const x = lerp(from[0], to[0]);
      const y = lerp(from[1], to[1]);

      return from.length === 3 && to.length === 3 ? [x, y, lerp(from[2], to[2])] : [x, y];
    }
  }

  return value;
}
