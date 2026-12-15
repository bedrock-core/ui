import type { AnimationCommand, AnimationTrack, AsepriteAnimation, JSX } from '@bedrock-core/ui-runtime';
import { childElements, factoryList, isAnimationTrack } from '@bedrock-core/ui-runtime/compile';
import type { IrNode } from '../nodes/utils/types';
import { assignPose, type Pose } from './targets';
import { animationError, pixelPair, validEndpoint, type Attachment, type Endpoint } from './timeline';

type Driver = NonNullable<AnimationTrack<Endpoint>['playback']>;

export interface ClipTargets {
  readonly playback: Driver;
  readonly tracks: Attachment[];
  readonly buttons: Map<JSX.Element, AnimationCommand['kind']>;
}

export interface AnimationAttachments {
  readonly clips: Map<Driver, ClipTargets>;
  readonly targets: Map<string, JSX.Element>;
  readonly inputs: Map<string, JSX.Element>;
  readonly routes: Map<string, JSX.Element[]>;
  readonly poses: Map<string, Pose>;
  readonly aseprite: Map<string, AsepriteAnimation>;
}

const props = ['alpha', 'offset', 'size', 'color', 'uv', 'frame', 'uvSize', 'clipRatio', 'clipDirection'] as const;
const validName = /^[\w-]+$/;

export function animationCommandOf(value: unknown): AnimationCommand {
  if (typeof value === 'object' && value !== null && 'kind' in value && (value.kind === 'play' || value.kind === 'reset')
    && 'playback' in value && typeof value.playback === 'object' && value.playback !== null) {
    return { kind: value.kind, playback: value.playback };
  }

  return animationError('a button needs a clip playback command.');
}

export function attachmentsOf(tree: JSX.Element, commands: ReadonlyMap<JSX.Element, AnimationCommand>): AnimationAttachments {
  const clips = new Map<Driver, ClipTargets>();
  const targets = new Map<string, JSX.Element>();
  const inputs = new Map<string, JSX.Element>();
  const routes = new Map<string, JSX.Element[]>();
  const poses = new Map<string, Pose>();
  const aseprite = new Map<string, AsepriteAnimation>();

  const group = (playback: Driver): ClipTargets => {
    const existing = clips.get(playback);

    if (existing !== undefined) { return existing; }

    const result = { playback, tracks: [], buttons: new Map<JSX.Element, AnimationCommand['kind']>() };

    clips.set(playback, result);

    return result;
  };

  const visit = (element: JSX.Element): void => {
    const { __animationId: id, __animationRoute: route, __animationProps: values } = element.props;
    const command = commands.get(element);

    if (typeof id === 'string') {
      if (!validName.test(id) || inputs.has(id)) { animationError(`invalid or duplicate animation input ${id}.`); }

      inputs.set(id, element);
    }

    if (command !== undefined) {
      group(command.playback).buttons.set(element, command.kind);
    }

    if (typeof route === 'string') {
      const entries = routes.get(route) ?? [];

      entries.push(element);
      routes.set(route, entries);
    }

    if (typeof values === 'object' && values !== null) {
      const valuesByProp = values as Partial<Record<typeof props[number], unknown>>;
      const target = `target_${targets.size}`;
      const pose: Pose = {};

      targets.set(target, element);

      if (valuesByProp.uv !== undefined && valuesByProp.frame !== undefined) { animationError('uv and frame both control the image texture window.'); }

      if (valuesByProp.uvSize !== undefined && valuesByProp.frame !== undefined) { animationError('the frame track supplies uvSize.'); }

      for (const prop of props) {
        const value = valuesByProp[prop];

        if (value === undefined) { continue; }

        if (prop === 'clipDirection') {
          if (value !== 'left' && value !== 'right' && value !== 'up' && value !== 'down') {
            return animationError(`invalid clipDirection on ${target}.`);
          }

          pose.clipDirection = value;
          continue;
        }

        const property = prop === 'clipRatio' ? 'clip' : prop;

        if (prop === 'frame' && typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'aseprite') {
          const size = 'frameSize' in value ? value.frameSize : undefined;

          if (!Array.isArray(size) || size.length !== 2 || !size.every(part => Number.isSafeInteger(part) && part > 0)) {
            return animationError(`Aseprite for ${target} requires positive integer frame dimensions.`);
          }

          aseprite.set(target, { kind: 'aseprite', frameSize: [size[0], size[1]], loop: !('loop' in value) || value.loop !== false });
        } else if (property !== 'uvSize' && isAnimationTrack(value)) {
          const playback = value.playback ?? {};
          const clip = group(playback);

          clip.tracks.push({ target, prop: property, step: value.step });
        } else if (prop === 'color' && Array.isArray(value) && value.length === 4 && value.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) {
          pose.color = [value[0], value[1], value[2], value[3]];
        } else if (prop === 'uvSize') {
          if (!pixelPair(value) || value.some(part => part <= 0)) {
            return animationError('uvSize requires a positive pixel pair.');
          }

          pose.uvSize = [...value];
        } else if (property === 'frame' || property === 'uvSize' || !validEndpoint(property, value)) {
          return animationError(`invalid ${prop} value on ${target}.`);
        } else {
          assignPose(pose, property, value);
        }
      }

      if (Object.keys(pose).length > 0) { poses.set(target, pose); }
    }

    const template = factoryList(element)?.rows[0];

    if (template) { visit(template.root); } else { childElements(element.props.children).forEach(visit); }
  };

  visit(tree);

  return { clips, targets, inputs, routes, poses, aseprite };
}

export function targetOf(targets: ReadonlyMap<string, JSX.Element>, nodes: ReadonlyMap<JSX.Element, IrNode>, id: string): { element: JSX.Element; node: IrNode } {
  const element = targets.get(id);
  const node = element === undefined ? undefined : nodes.get(element);

  if (element === undefined || node === undefined) { return animationError(`unknown animation control ${id}.`); }

  return { element, node };
}
