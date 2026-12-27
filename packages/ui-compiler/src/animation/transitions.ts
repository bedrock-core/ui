import type { ScreenTransitions } from '@bedrock-core/ui-runtime';
import { ContainerScreenError, transitionRoutes, type TransitionRoutes } from '@bedrock-core/ui-runtime/compile';
import type { PressSignal } from '../client-press';

export interface TransitionPlan {
  config: ScreenTransitions;
  routes: TransitionRoutes;
  addon: string;
  local: string[];
  exits: string[];
}

function check(condition: boolean, message: string): void {
  if (!condition) { throw new ContainerScreenError('Screen transitions: ' + message); }
}

export function transitionPlan(config: ScreenTransitions, addon: string): TransitionPlan {
  const routes = transitionRoutes(config);
  const names = [...routes.actions, ...routes.sizes];

  check(names.every(name => /^[a-zA-Z0-9_-]+$/.test(name)), 'invalid action or size name.');
  check(routes.sizes.includes(routes.initial), 'the initial size is missing.');
  check(routes.arrivals.every(name => routes.actions.includes(name)), 'unknown arrival action.');
  check(config.duration === undefined || (Number.isFinite(config.duration) && config.duration > 0), 'duration must be positive.');

  for (const dimensions of Object.values(config.sizes ?? {})) {
    check(dimensions.length === 2 && dimensions.every(value => typeof value === 'number'
      ? Number.isFinite(value) && value > 0
      : /^\d+(?:\.\d+)?%$/.test(value) && parseFloat(value) > 0), 'use positive pixel or percentage dimensions.');
  }

  for (const motion of [config.enter, config.exit, ...Object.values(config.actions ?? {})]) {
    if (motion?.kind === 'resize') {
      check(motion.sizes[0] !== motion.sizes[1] && motion.sizes.every(size => routes.sizes.includes(size)), 'resize needs two declared sizes.');
    } else if (motion?.kind === 'slide') {
      check(typeof motion.distance === 'number'
        ? Number.isFinite(motion.distance) && motion.distance > 0
        : /^\d+(?:\.\d+)?%$/.test(motion.distance) && parseFloat(motion.distance) > 0, 'use a positive slide distance.');
    }
  }

  return { config, routes, addon, local: [], exits: [] };
}

export function transitionEvent(addon: string, action: string, local: boolean): string {
  return 'button.' + addon + (local ? '_local_' : '_exit_') + action;
}

/** Disarms whatever an earlier press chose for the closing screen. */
export function transitionClearEvent(addon: string): string {
  return 'button.' + addon + '_exit_clear';
}

/** The choice of a press that closes the screen without moving it. */
export const STAY = 'stay';

export function transitionResetEvent(addon: string, action: string): string {
  return 'button.' + addon + '_reset_local_' + action;
}

/** A press with no transition of its own keeps the screen in place as it closes. */
export function staySignals(plan: TransitionPlan): PressSignal[] {
  if (!plan.exits.includes(STAY)) { plan.exits.push(STAY); }

  return [{ event: transitionEvent(plan.addon, STAY, false), clear: transitionClearEvent(plan.addon) }];
}

export function transitionSignals(plan: TransitionPlan | undefined, action: string, local: boolean, row: boolean): PressSignal[] {
  if (!plan) { throw new ContainerScreenError('A transition needs a Screen with transitions.'); }

  const { routes, config, addon } = plan;

  check(routes.actions.includes(action), 'unknown action "' + action + '".');

  const used = local ? plan.local : plan.exits;

  const exit = config.exit?.kind === 'slide' ? config.exit : undefined;

  return (row ? routes.actions : [action]).flatMap<PressSignal>((name) => {
    const motion = config.actions![name];
    const at = row ? { row: routes.actions.indexOf(name) } : {};

    // With an exit slide the pop moves the screen by itself, and a press only says how it differs.
    if (!local && exit) {
      const clear = transitionClearEvent(addon);

      if (motion.kind === 'slide' && motion.direction === exit.direction && motion.distance === exit.distance) {
        return [{ event: clear, ...at }];
      }

      if (!used.includes(name)) { used.push(name); }

      return [{ event: transitionEvent(addon, name, false), clear, ...at }];
    }

    // Every native pop already fades, including a selection of the current destination.
    if (!local && motion.kind === 'fade') { return []; }

    if (!used.includes(name)) { used.push(name); }

    if (local) { return [{ event: transitionEvent(addon, name, true), reset: transitionResetEvent(addon, name) }]; }

    return [{ event: transitionEvent(addon, name, false), ...at }];
  });
}
