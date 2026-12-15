import type { JSX } from '@bedrock-core/ui-runtime';
import { animationPressEvent, type PressSignal, withPressEvent } from '../client-press';
import { swapControlName } from '../nodes/primitives/swap';
import { ControlIndex } from '../control-index';
import { FULL, topLeft } from '../faces';
import type { AnimationReference, Control, ControlEntry, Document } from '../jsonui';
import type { IrNode } from '../nodes/utils/types';
import { asepriteOnce, type ReadTextureMetadata } from './aseprite';
import { type AnimationAttachments, targetOf } from './attachments';
import { binding, signalSources } from './signals';
import { animatedVisual, mountTarget, poseAt, type Pose } from './targets';
import { animationError, timelineOf, type Track } from './timeline';
import { trackPose, type Playback } from './tracks';

function checkTarget(node: IrNode, image: boolean, color: boolean): void {
  if (image && node.kind !== 'image') { animationError(`${node.name} needs an Image for texture animation.`); }

  if (color && node.kind !== 'image' && node.kind !== 'text') { animationError(`${node.name} needs Text or Image for color animation.`); }
}

/** Attach prop tracks and connect their drivers to the native screen document. */
export function compileAnimations(
  attachments: AnimationAttachments, nodes: ReadonlyMap<JSX.Element, IrNode>, document: Document,
  nativePresses: ReadonlyMap<string, readonly PressSignal[]>,
  readTextureMetadata?: ReadTextureMetadata,
): void {
  if (attachments.clips.size === 0 && attachments.poses.size === 0 && attachments.aseprite.size === 0 && nativePresses.size === 0) { return; }

  const prefix = `${document.namespace}_animation`;
  const screen = document.screen;

  if (screen === undefined || typeof screen === 'string' || 'modifications' in screen) { return animationError('missing screen controls.'); }

  const index = new ControlIndex(document);
  const { state, sliderSource } = signalSources({ document, screen, prefix, attachments, nodes, index });
  const namedPress = (id: string): string => animationPressEvent(document.namespace, id);

  const bindPress = (nativeName: string, eventId: string, reset?: string): void => {
    index.replace(nativeName, (entry) => {
      const [[name, control]] = Object.entries(entry);

      return { [name]: withPressEvent(control, eventId, reset) };
    });
  };

  nativePresses.forEach((signals, name) => signals.forEach(({ event, reset }) => bindPress(name, event, reset)));

  for (const [id, pose] of attachments.poses) {
    const { node } = targetOf(attachments.targets, nodes, id);
    const direct = pose.offset === undefined && pose.size === undefined;

    checkTarget(node, pose.uv !== undefined || pose.uvSize !== undefined || pose.clip !== undefined || pose.clipDirection !== undefined, pose.color !== undefined);
    mountTarget(index, {
      id, node, copies: false, alphaOnly: Object.keys(pose).length === 1 && pose.alpha !== undefined,
      ...direct ? { directPose: (): Pose => pose } : {},
      visual: control => animatedVisual(control, pose),
    });
  }

  for (const [id, { frameSize, loop }] of attachments.aseprite) {
    const { node } = targetOf(attachments.targets, nodes, id);

    if (node.kind !== 'image') { return animationError(`${node.name} needs an Image for texture animation.`); }

    const name = `${prefix}_${node.name}_aseprite`;
    let uv: AnimationReference = `@${document.namespace}.${name}`;

    if (loop === false) {
      if (node.address !== undefined) { return animationError('Aseprite play-once requires a fixed Image texture.'); }

      uv = asepriteOnce(document, name, node.texture, frameSize, readTextureMetadata?.(node.texture));
    } else {
      document[name] = { anim_type: 'aseprite_flip_book', initial_uv: [0, 0], next: uv };
    }

    mountTarget(index, { id, node, copies: false, directPose: () => ({ uv, uvSize: [...frameSize] }),
      visual: control => animatedVisual(control, { uv, uvSize: [...frameSize] }),
    });
  }

  for (const [ordinal, clip] of [...attachments.clips.values()].entries()) {
    const { playback: config, tracks: steps, buttons } = clip;

    if (steps.length === 0) { return animationError('a button references a clip with no attached props.'); }

    const timeline = timelineOf(steps);
    const clipName = `${prefix}_clip_${ordinal}`;

    const scrub = 'from' in config;
    const on = scrub ? undefined : config.on;
    const autoplay = !scrub && (on?.kind === 'mount' || (on === undefined && config.autoplay !== false));
    const event = on?.kind === 'press' || (!scrub && !autoplay && on === undefined);
    const copies = scrub || (!autoplay && !event);
    const loop = !scrub && config.loop === true;
    const eventId = (kind: 'play' | 'reset'): string => `button.${clipName}_${kind}`;
    const commands = new Set(buttons.values());

    if (buttons.size > 0 && !event) { return animationError('press actions need an event-driven clip. Set autoplay to false for explicit actions.'); }

    if (event && on === undefined && !commands.has('play')) { return animationError('a clip with autoplay: false needs a play button or an input driver.'); }

    const off = scrub ? undefined : config.resetOn;

    if (off !== undefined && (autoplay || (event && off.kind !== 'press'))) {
      return animationError('resetOn needs a matching press, toggle, or route driver.');
    }

    const play = on?.kind === 'press' ? namedPress(on.target) : event ? eventId('play') : undefined;
    const reset = event && off?.kind === 'press' ? namedPress(off.target) : commands.has('reset') ? eventId('reset') : undefined;

    if (play !== undefined && play === reset) { return animationError('play and reset need distinct press inputs.'); }

    for (const [element, command] of buttons) {
      const node = nodes.get(element)!;

      bindPress(node.kind === 'swap' ? swapControlName(document.namespace, node.id) : node.name, (command === 'play' ? play : reset)!);
    }

    const references = (tracks: readonly Track[], name: string, playback?: Playback): Pose =>
      trackPose(document, tracks, timeline.duration, name, { ...playback, loop });

    const mount = (id: string, tracks: readonly Track[], visual: (control: Control, name: string) => ControlEntry[], playback: Playback = {}): void => {
      const { node } = targetOf(attachments.targets, nodes, id);
      const image = tracks.some(track => track.property === 'uv' || track.property === 'clip');
      const alphaOnly = tracks.every(track => track.property === 'alpha');
      const geometry = tracks.some(track => track.property === 'offset' || track.property === 'size');
      const direct = !copies && !geometry && (autoplay || alphaOnly || (node.kind === 'image' && node.address !== undefined));
      const trackName = `${clipName}_${node.name}`;

      checkTarget(node, image, tracks.some(track => track.property === 'color'));
      mountTarget(index, {
        id, node, copies, alphaOnly: direct && alphaOnly,
        ...direct ? { directPose: (): Pose => references(tracks, trackName, playback), reset: playback.reset } : {},
        visual: control => visual(control, trackName),
      });
    };

    const targets = timeline.tracks;

    if (scrub) {
      if ([...targets.values()].some(tracks => tracks.some(track => track.segments.some(segment => segment.easing === 'spring')))) {
        return animationError('spring easing requires native playback and cannot be sampled by a slider.');
      }

      const { node, element } = targetOf(attachments.inputs, nodes, config.from.target);
      const [min, max] = config.range;

      if (node.kind !== 'slider' || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
        return animationError('scrubbing needs a native modal slider and an increasing finite range.');
      }

      const source = sliderSource(node);
      const first = Number(element.nativeArgs?.min);
      const step = Number(element.nativeArgs?.step) || 1;
      const last = Number(element.nativeArgs?.max);

      for (const [id, tracks] of targets) {
        mount(id, tracks, control => Array.from({ length: node.steps }, (_, stop): ControlEntry => {
          const value = Math.min(last, first + stop * step);
          const progress = Math.max(0, Math.min(1, (value - min) / (max - min)));
          const native = node.valueRange === undefined ? value : stop;

          return { [`pose_${stop}`]: { type: 'panel', ...topLeft, size: FULL, visible: '#visible',
            property_bag: { '#visible': stop === node.value }, bindings: [binding(`(#native = ${native})`, '#visible', source)],
            controls: animatedVisual(control, poseAt(tracks, progress * timeline.duration)),
          } };
        }));
      }
    } else if (autoplay || event) {
      const playback = { play, reset };

      for (const [id, tracks] of targets) {
        mount(id, tracks, (control, name) => animatedVisual(control, references(tracks, name, playback), reset), playback);
      }
    } else {
      const pair = on?.kind === 'change'
        ? off?.kind === 'change' && off.target === on.target && off.value !== on.value
        : on?.kind === 'routeEnter' && off?.kind === 'routeLeave' && off.route === on.route;

      if (!pair || on === undefined || on.kind === 'mount') { return animationError('a clip needs a matching state or route reset.'); }

      const signal = state(on);
      const positive = on.kind !== 'change' || on.value;
      const active = positive ? '#toggle_state' : '(not #toggle_state)';
      const initial = signal.initial === positive;

      for (const [id, tracks] of targets) {
        mount(id, tracks, (control, name): ControlEntry[] => {
          document[`${name}_active`] = { type: 'panel', ...topLeft, size: FULL, controls: animatedVisual(control, references(tracks, name)) };

          return [
            { playing: { type: 'collection_panel', ...topLeft, size: FULL,
              factory: { name, control_name: `@${document.namespace}.${name}_active` },
              property_bag: { '#collection_length': initial ? 1 : 0 },
              bindings: [binding(`(${active} * 1)`, '#collection_length', signal.name)],
            } },
            { ready: { type: 'panel', ...topLeft, size: FULL, visible: '#visible',
              property_bag: { '#visible': !initial }, bindings: [binding(`(not ${active})`, '#visible', signal.name)],
              controls: animatedVisual(control, poseAt(tracks, 0)),
            } },
          ];
        });
      }
    }
  }
}
