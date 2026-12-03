import type { FlipbookOptions } from '@bedrock-core/ui-runtime';
import type { Control } from '../jsonui';

const positiveInteger = (value: number): boolean => Number.isSafeInteger(value) && value > 0;

export function validFlipbook({ frameSize, frameCount, fps }: FlipbookOptions): boolean {
  return Array.isArray(frameSize) && frameSize.length === 2
    && positiveInteger(frameSize[0]) && positiveInteger(frameSize[1])
    && positiveInteger(frameCount) && positiveInteger(fps) && Number.isSafeInteger(frameSize[0] * frameCount);
}

export function flipbookFrame({ frameSize, frameCount, fps }: FlipbookOptions, time: number): [number, number] {
  const frame = Math.min(frameCount - 1, Math.floor(time * fps + 1e-9));

  return [frame * frameSize[0], 0];
}

export function flipbookStage({ frameSize, frameCount, fps, reversible }: FlipbookOptions): Control {
  return { anim_type: 'flip_book', initial_uv: [0, 0], frame_step: frameSize[0], frame_count: frameCount, fps,
    ...reversible === true ? { reversible: true } : {},
  };
}
