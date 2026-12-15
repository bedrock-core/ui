import type { ControlIndex } from '../control-index';
import { FULL, topLeft } from '../faces';
import type { AnimationReference, Control, ControlEntry, Measure } from '../jsonui';
import type { IrNode } from '../nodes/utils/types';
import { animationError, pixelPair, sample, type Property, type Sample, type Track } from './timeline';

export const zero: [number, number] = [0, 0];

export function controlOf(entry: ControlEntry): [string, Control] {
  const [result] = Object.entries(entry);

  if (result === undefined) { return animationError('missing native control.'); }

  return result;
}

export interface Pose {
  alpha?: number | AnimationReference;
  offset?: [Measure, Measure] | AnimationReference;
  size?: [Measure, Measure] | AnimationReference;
  color?: Exclude<Control['color'], '#color'>;
  uv?: NonNullable<Control['uv']>;
  uvSize?: [number, number];
  clip?: number | AnimationReference;
  clipDirection?: NonNullable<Control['clip_direction']>;
}

export function assignPose(pose: Pose, property: Property, value: Sample): void {
  if ((property === 'alpha' || property === 'clip') && typeof value === 'number') {
    pose[property] = value;
  } else if (property === 'color' && typeof value !== 'number' && value.length === 3) {
    pose.color = [...value];
  } else if (property === 'uv' && pixelPair(value)) {
    pose.uv = [...value];
  } else if ((property === 'offset' || property === 'size') && typeof value !== 'number' && value.length === 2) {
    pose[property] = [...value];
  }
}

export function poseAt(tracks: readonly Track[], time: number): Pose {
  const result: Pose = {};

  for (const track of tracks) {
    const value = sample(track, time);

    assignPose(result, track.property, value);

    const frameSize = track.segments[0]?.flipbook?.frameSize;

    if (frameSize !== undefined && typeof value !== 'number') {
      result.uvSize = [...frameSize];
    }
  }

  return result;
}

function animationFlags(values: readonly unknown[], reset?: string): Pick<Control, 'disable_anim_fast_forward' | 'animation_reset_name'> {
  if (!values.some(value => typeof value === 'string')) { return {}; }

  return { disable_anim_fast_forward: true, ...reset === undefined ? {} : { animation_reset_name: reset } };
}

function drawablePose(control: Control, { alpha, color, uv, uvSize, clip, clipDirection }: Pose, reset?: string): Control {
  const glyphs = color === undefined ? undefined : control.controls?.find(entry => entry.glyphs?.type === 'label');

  return {
    ...alpha === undefined
      ? {}
      : { alpha,
          ...control.controls === undefined ? {} : { propagate_alpha: true },
        },
    ...uv === undefined ? {} : { uv, bilinear: false },
    ...uvSize === undefined ? {} : { uv_size: uvSize },
    ...clip === undefined ? {} : { clip_ratio: clip },
    ...clipDirection !== undefined || clip !== undefined ? { clip_direction: clipDirection ?? control.clip_direction ?? 'left' } : {},
    ...color === undefined
      ? {}
      : glyphs === undefined
        ? { color }
        : { controls: control.controls?.map(entry => entry === glyphs
            ? { glyphs: { ...entry.glyphs, color, ...animationFlags([color], reset) } }
            : entry) },
    ...animationFlags([alpha, uv, clip, glyphs === undefined ? color : undefined], reset),
  };
}

/** Keep the layout box stable while applying the track to an inner visual. */
export function animatedVisual(control: Control, pose: Pose, reset?: string): ControlEntry[] {
  const { visible: _visible, ...rest } = control;
  const size: Control['size'] = control.type === 'stack_panel'
    ? [control.size?.[0] === '100%c' ? '100%c' : '100%', control.size?.[1] === '100%c' ? '100%c' : '100%']
    : FULL;
  const visual: Control = { ...rest, ...topLeft, size, offset: zero, layer: 0,
    ...drawablePose(control, pose, reset),
  };

  return [{ motion: { type: 'panel', ...topLeft, size: pose.size ?? size, offset: pose.offset ?? zero,
    ...animationFlags([pose.offset, pose.size], reset), controls: [{ visual }],
  } }];
}

/** Retain the collection index on the native label or image that reads it. */
function carrierVisual(control: Control, address: number): Control | undefined {
  if (control.collection_index === address) { return control; }

  for (const entry of control.controls ?? []) {
    const match = carrierVisual(controlOf(entry)[1], address);

    if (match !== undefined) { return match; }
  }

  return undefined;
}

/** An offset wrapper keeps the target image on its inner visual. */
function imageVisual(control: Control): Control | undefined {
  if (control.type === 'image') { return control; }

  const motion = control.controls?.find(entry => entry.motion !== undefined)?.motion;
  const visual = motion?.controls?.find(entry => entry.visual !== undefined)?.visual;

  return visual === undefined ? undefined : imageVisual(visual);
}

function frame(control: Control, controls: ControlEntry[]): Control {
  const { size, min_size, max_size, offset, anchor_from, anchor_to, layer, visible } = control;

  return { type: 'panel', size, min_size, max_size, offset, anchor_from, anchor_to, layer, visible, controls };
}

const copiedInput = new Set(['button', 'toggle', 'slider', 'slider_box', 'edit_box', 'dropdown', 'input_panel', 'scroll_view']);

/** Sampled poses and state playback have more than one mounted face. */
function canCopyVisual(control: Control): boolean {
  return control.collection_name === undefined && control.factory === undefined && control.bindings === undefined
    && (control.type === undefined || !copiedInput.has(control.type))
    && (control.controls ?? []).every(entry => Object.values(entry).every(canCopyVisual));
}

interface TargetAnimation {
  readonly id: string;
  readonly node: IrNode;
  readonly copies: boolean;
  readonly alphaOnly?: boolean;
  readonly directPose?: () => Pose;
  readonly reset?: string;
  readonly visual: (control: Control) => ControlEntry[];
}

/** Attach the clip after host filling so native bindings stay on their owning controls. */
export function mountTarget(index: ControlIndex, { id, node, copies, alphaOnly, directPose, reset, visual }: TargetAnimation): void {
  if ((!alphaOnly && !['panel', 'image', 'text'].includes(node.kind)) || node.name === 'root' || node.carriedLook !== undefined
    || (node.kind === 'panel' && node.selection !== undefined) || node.carriedVisible !== undefined) {
    return animationError(`${id} must be a stable Image, Text, or Panel inside the screen canvas.`);
  }

  index.replace(node.name, (entry) => {
    const [name, control] = controlOf(entry);

    if (directPose !== undefined) {
      const carrier = node.kind === 'image' || node.kind === 'text' ? node.address : undefined;
      const drawable = carrier === undefined
        ? node.kind === 'image' ? imageVisual(control) : control
        : carrierVisual(control, carrier);

      if (drawable === undefined) { return animationError(`${id} is missing its native drawable control.`); }

      Object.assign(drawable, drawablePose(drawable, directPose(), reset));

      return entry;
    }

    if (name.includes('@') || control.collection_name !== undefined || control.bindings !== undefined || (copies && !canCopyVisual(control))) {
      return animationError(`${id} uses a host carrier or shared control and cannot own this animation.`);
    }

    return { [name]: frame(control, visual(control)) };
  });
}
