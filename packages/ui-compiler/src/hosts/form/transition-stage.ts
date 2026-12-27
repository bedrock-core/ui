import type { ScreenMotion } from '@bedrock-core/ui-runtime';
import { ContainerScreenError, transitionTitle } from '@bedrock-core/ui-runtime/compile';
import { STAY, transitionClearEvent, transitionEvent, transitionResetEvent, type TransitionPlan } from '../../animation/transitions';
import { swap } from '../../faces/utils/swap';
import type { AnimationReference, Control, ControlEntry, Document, Measure } from '../../jsonui';

type Pair = [Measure, Measure];
const full: Pair = ['100%', '100%'];
const origin: Pair = [0, 0];
/** How far `common.screen_exit_animation_pop_offset` moves a screen's content to the right. */
const VANILLA_POP = '25%';
const playback = { propagate_alpha: true, disable_anim_fast_forward: true };

function buffers(side: 'top' | 'bottom' | 'left' | 'right'): ControlEntry[] {
  const axis = side === 'top' || side === 'bottom' ? 'vertical' : 'horizontal';
  const order = side === 'top' || side === 'left' ? ['outer', 'inner'] : ['inner', 'outer'];

  return order.map(zone => ({
    [zone + '_' + side + '@common.' + side + '_safezone_' + axis + '_buffer']: { $safezone_binding_name: '#safezone_' + zone + '_' + side },
  }));
}

// This mount bypasses vanilla's moving content, so restore the safe area around the stage.
export function transitionFrame(): Control {
  return {
    type: 'stack_panel', orientation: 'horizontal', size: full,
    controls: [
      ...buffers('left'),
      { column: {
        type: 'stack_panel', orientation: 'vertical', size: ['fill', '100%'],
        controls: [...buffers('top'), { 'page@$transition_page': { size: ['100%', 'fill'] } }, ...buffers('bottom')],
      } },
      ...buffers('right'),
    ],
  };
}

function displacement(motion: ScreenMotion, incoming = false): Pair {
  if (motion.kind !== 'slide') { return origin; }

  const { direction, distance } = motion;
  const negative = (direction === 'up' || direction === 'left') !== incoming;
  const delta = !negative ? distance : typeof distance === 'number' ? -distance : '-' + distance;

  return direction === 'left' || direction === 'right' ? [delta, 0] : [0, delta];
}

/** `a - b` for offsets that may mix pixels and percentages. */
function less(a: Measure, b: Measure): Measure {
  const percent = (value: Measure): number => typeof value === 'number' ? 0 : parseFloat(value);
  const pixels = (value: Measure): number => typeof value === 'number' ? value : 0;
  const share = percent(a) - percent(b);
  const fixed = pixels(a) - pixels(b);

  if (!share) { return fixed; }

  return share + '%' + (fixed ? (fixed < 0 ? ' - ' : ' + ') + Math.abs(fixed) + 'px' : '');
}

function halfway(a: Measure, b: Measure): Measure {
  if (typeof a === 'number' && typeof b === 'number') { return (a + b) / 2; }

  if (typeof a === 'string' && typeof b === 'string') { return (parseFloat(a) + parseFloat(b)) / 2 + '%'; }

  if (typeof a === 'number') { return halfway(b, a); }

  return parseFloat(a) / 2 + '% + ' + Number(b) / 2 + 'px';
}

// Each side reserves half the unused space. The toggle retains the destination
// after playback, so neither the window nor its client state has to be replaced.
function sideGap(a: Measure, b: Measure = a): Measure {
  const percent = (value: Measure): number => typeof value === 'number' ? 0 : parseFloat(value);
  const pixels = (value: Measure): number => typeof value === 'number' ? value : 0;
  const remaining = 50 - (percent(a) + percent(b)) / 4;
  const inset = (pixels(a) + pixels(b)) / 4;

  return remaining + '%' + (inset ? ' - ' + inset + 'px' : '');
}

// The button can toggle on pointer down. The window changes direction only when playback starts.
function resizeSource(name: string, play: string): ControlEntry {
  const face: Control = { type: 'panel', size: [0, 0] };
  const toggle = swap({ group: name }, { on: face, off: face }, { size: [0, 0] });

  return { [name]: {
    ...toggle, focus_enabled: false, sound_volume: 0,
    button_mappings: [{ from_button_id: play, to_button_id: 'button.menu_select', mapping_type: 'global', consume_event: false }],
  } };
}

type Define = (name: string, track: Control) => AnimationReference;
type ResizeWindow = (window: ControlEntry, arriving: boolean) => ControlEntry;

function localResize(
  plan: TransitionPlan, define: Define, track: Control, action: string, size: string, opposite: string,
  target: Pair, other: Pair, exit?: string,
): ResizeWindow {
  const { addon } = plan;
  const play = transitionEvent(addon, action, true);
  const reset = transitionResetEvent(addon, action);
  const source = addon + '_resize_state_' + action;

  return (window, arriving) => {
    let child = window;

    for (const axis of [1, 0]) {
      const direction = axis === 0 ? 'horizontal' : 'vertical';
      const gap = (amount: Measure): Pair => axis === 0 ? [amount, '100%'] : ['100%', amount];
      const sides = [false, true].map((changed): Control => {
        const from = (changed ? target : other)[axis];
        const to = (changed ? other : target)[axis];
        const name = 'local_resize_' + action + '_' + direction + '_' + (changed ? opposite : size);
        const start = gap(sideGap(from));
        const end = gap(sideGap(to));
        const mid = gap(sideGap(from, to));
        const anims: AnimationReference[] = [];

        if (arriving && !changed) { anims.push(define(name + '_arrive', { ...track, from: mid, to: end })); }

        if (exit) {
          anims.push(define(name + '_exit', { ...track, resettable: true, from: end, to: mid, play_event: transitionEvent(addon, exit, false) }));
        }

        anims.push(define(name, { ...track, from: start, to: end, play_event: play, reset_event: reset, resettable: true }));

        return {
          type: 'panel', min_size: [0, 0], size: end, anims, animation_reset_name: reset, disable_anim_fast_forward: true,
          visible: !changed, bindings: [{ binding_type: 'view', source_control_name: source,
            source_property_name: changed ? '#toggle_state' : '(not #toggle_state)', target_property_name: '#visible' }],
        };
      });
      const [[key, control]] = Object.entries(child);

      child = { [direction]: {
        type: 'stack_panel', orientation: direction, size: full, propagate_alpha: true,
        controls: [
          { before: sides[0] }, { before_changed: sides[1] },
          { [key]: { ...control, size: gap('fill') } },
          { after: sides[0] }, { after_changed: sides[1] },
        ],
      } };
    }

    return { resize: { type: 'panel', size: full, propagate_alpha: true, controls: [resizeSource(source, play), child] } };
  };
}

/** The stage owns the only screen exit clock. Input-specific motion never submits or ends a form. */
export function transitionPages(
  router: Document, plan: TransitionPlan, prefix: string, title: string, cell: string, inContent = false,
): { key: string; page: Control }[] {
  const { config, routes, addon } = plan;
  const ns = router.namespace;
  const push = config.duration ?? '$transition_time_push';
  const pop = config.duration ?? '$transition_time_pop';
  const timing = { duration: pop, easing: config.easing ?? 'in_out_sine' } as const;
  const open = { duration: push, easing: config.easing ?? 'out_cubic', resettable: false } as const;

  const ref = (name: string): AnimationReference => `@${ns}.${prefix}_${name}`;

  const define = (name: string, track: Control): AnimationReference => {
    router[prefix + '_' + name] = track;

    return ref(name);
  };

  const fadeOut = define('exit', { ...timing, anim_type: 'alpha', from: 1, to: 0, play_event: 'screen.exit_pop', end_event: 'screen.exit_end' });
  const fadeIn = define('enter', { ...timing, anim_type: 'alpha', from: 0, to: 1, resettable: false });
  const openFade = define('open', { ...open, anim_type: 'alpha', from: 0, to: 1 });
  const offset = (motion: ScreenMotion, incoming: boolean, event?: string): Control => ({
    ...open, duration: incoming ? push : pop, anim_type: 'offset',
    easing: config.easing ?? (motion.kind === 'slide' && (motion.direction === 'up' || motion.direction === 'down')
      ? incoming ? 'out_sine' : 'in_sine'
      : 'out_cubic'),
    from: incoming ? displacement(motion, true) : origin, to: incoming ? origin : displacement(motion),
    ...event && { play_event: event },
  });
  // The pop slides the screen out in its exit direction, so a press never moves the
  // button under the pointer. A press that leaves another way arms a layer holding
  // the difference, which plays on the same pop.
  const exit = config.exit?.kind === 'slide' ? config.exit : undefined;
  const leaving = exit && offset(exit, false, 'screen.exit_pop');
  // Screen content also rides vanilla's pop offset, so a window there adds only what is left of the exit.
  const close = exit && leaving && (inContent
    ? define('close_content', { ...leaving, to: [less(displacement(exit)[0], VANILLA_POP), displacement(exit)[1]] })
    : define('close', leaving));
  const layers: Control[] = [];

  for (const action of plan.exits) {
    const motion = action === STAY ? undefined : config.actions![action];

    if (exit && leaving) {
      const [x, y] = motion && motion.kind !== 'resize' ? displacement(motion) : origin;
      const [exitX, exitY] = displacement(exit);
      const armed = { resettable: true, reset_event: transitionClearEvent(addon) };
      const go = define('leave_' + action + '_go', { ...leaving, ...armed, to: [less(x, exitX), less(y, exitY)] });

      layers.push({ offset: define('leave_' + action, {
        ...leaving, ...armed, duration: 0.01, from: origin, to: origin, play_event: transitionEvent(addon, action, false), next: go,
      }) });
    } else if (motion?.kind === 'slide') {
      layers.push({ offset: define('leave_' + action, offset(motion, false, transitionEvent(addon, action, false))) });
    }
  }

  // Bedrock follows next immediately. A fresh press resets and starts a finite chain.
  for (const action of plan.local) {
    const motion = config.actions![action];

    if (motion.kind === 'resize') { continue; }

    const play = transitionEvent(addon, action, true);
    const name = 'local_' + action;
    const reset = transitionResetEvent(addon, action);
    const local = { ...timing, resettable: true, reset_event: reset };
    const alpha = define(name + '_out', { ...local, anim_type: 'alpha', from: 1, to: 0, play_event: play,
      next: define(name + '_in', { ...local, anim_type: 'alpha', from: 0, to: 1 }) });

    layers.push({ alpha, animation_reset_name: reset, ...motion.kind === 'slide' && { offset: define(name + '_start', {
      ...offset(motion, false, play), ...local,
      next: define(name + '_end', { ...offset(motion, true), ...local }),
    }) } });
  }

  const pages = [];
  const dimensions = (size: string): Pair => config.sizes ? [...config.sizes[size]] : full;

  for (const size of routes.sizes) {
    const target = dimensions(size);
    const track = { ...timing, anim_type: 'size', resettable: false } as const;

    const applies = (action: string): boolean => {
      const motion = config.actions![action];

      return motion.kind === 'resize' && motion.sizes.includes(size);
    };

    const localActions = plan.local.filter(applies);
    const exitActions = plan.exits.filter(applies);

    if (localActions.length > 1) { throw new ContainerScreenError('A screen size can have only one local resize action.'); }

    if (exitActions.length > 1) { throw new ContainerScreenError('A screen size can have only one resize action.'); }

    const [local] = localActions;
    const [exit] = exitActions;
    const resize = config.actions?.[local ?? exit];
    let localSize: ResizeWindow | undefined;
    let exitSize: AnimationReference | undefined;

    if (resize?.kind === 'resize') {
      const opposite = resize.sizes[0] === size ? resize.sizes[1] : resize.sizes[0];
      const other = dimensions(opposite);

      if (local) {
        localSize = localResize(plan, define, track, local, size, opposite, target, other, exit);
      } else {
        const middle: Pair = [halfway(target[0], other[0]), halfway(target[1], other[1])];

        exitSize = define('resize_' + size, { ...track, from: target, to: middle, play_event: transitionEvent(addon, exit, false) });
      }
    }

    for (const enter of [undefined, ...routes.arrivals]) {
      const motion = enter === undefined ? config.enter : config.actions![enter];
      const anims: AnimationReference[] = [];

      if (motion?.kind === 'resize') {
        if (!motion.sizes.includes(size)) { continue; }

        const [a, b] = motion.sizes.map(dimensions);

        if (!localSize) {
          anims.push(define('arrive_' + enter + '_' + size, { ...timing, anim_type: 'size', resettable: false,
            from: [halfway(a[0], b[0]), halfway(a[1], b[1])], to: target }));
        }

        anims.push(fadeIn);
      } else if (motion?.kind === 'slide') {
        anims.push(define(enter === undefined ? 'entrance' : 'arrive_' + enter, offset(motion, true)), openFade);
      } else { anims.push(fadeIn); }

      const window: ControlEntry = { ['window@' + cell]: { ...playback, anchor_from: 'center', anchor_to: 'center',
        size: exitSize ?? target, ...close && { offset: close }, anims } };
      // Each simultaneous offset or opacity animation needs its own native owner.
      const content = layers.reduceRight<ControlEntry>((child, layer, index) => ({
        ['motion_' + index]: { type: 'panel', size: full, ...playback, ...layer, controls: [child] },
      }), localSize ? localSize(window, motion?.kind === 'resize') : window);
      const page: Control = {
        type: 'panel', size: full,
        controls: [
          { stage: { type: 'panel', size: full, ...playback, animation_reset_name: 'screen_animation_reset', anims: [fadeOut], controls: [content] } },
          { ['cursor@' + ns + '.' + addon + '_cursor']: {} },
          // Escape and the controller's back button leave the default way, whatever was armed before.
          ...close
            ? [{ cancel_observer: {
              type: 'button', size: [0, 0], consume_event: false, focus_enabled: false,
              button_mappings: [{
                from_button_id: 'button.menu_cancel', to_button_id: transitionClearEvent(addon), mapping_type: 'global', consume_event: false,
              }],
            } } satisfies ControlEntry]
            : [],
        ],
      };

      pages.push({ key: transitionTitle(title, { size, enter }, routes), page });
    }
  }

  return pages;
}
