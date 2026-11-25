import type { AnimationStep } from '@bedrock-core/ui-runtime/compile';
import type { AnimationReference, Document } from '../jsonui';
import { animationError, timelineOf } from './timeline';
import { emitTrack } from './tracks';

export type ReadTextureMetadata = (texture: string) => unknown;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Compile exported coordinates into finite holds, ending on the last frame. */
export function asepriteOnce(
  document: Document, name: string, texture: string, size: readonly [number, number], metadata: unknown,
): AnimationReference {
  if (!isRecord(metadata) || !Array.isArray(metadata.frames) || metadata.frames.length === 0) {
    return animationError(`Aseprite play-once requires the Array-format texture metadata for ${texture}.`);
  }

  const children = metadata.frames.map((entry: unknown, index: number): AnimationStep => {
    if (!isRecord(entry) || !isRecord(entry.frame)) {
      return animationError(`Invalid Aseprite frame ${index + 1} for ${texture}.`);
    }

    const { frame: { x, y, w, h }, duration, trimmed, rotated } = entry;

    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0
      || w !== size[0] || h !== size[1] || trimmed === true || rotated === true
      || typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration <= 0) {
      return animationError(`Aseprite frame ${index + 1} for ${texture} needs the requested frame size, no trimming or rotation, and a positive duration.`);
    }

    return { kind: 'timing', from: [x, y], to: [x, y], duration: duration / 1000 };
  });
  const timeline = timelineOf([{ target: name, prop: 'uv', step: { kind: 'sequence', children } }]);

  return emitTrack(document, timeline.tracks.get(name)![0], timeline.duration, name, {});
}
