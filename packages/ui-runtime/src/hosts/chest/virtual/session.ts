import { type ItemStack, type Player, world } from '@minecraft/server';
import { containerHandlers, containerHost, containerRoot } from '../../../components/Container';
import type { ContainerEvent } from '../../../core/events';
import { getFibersForOwner, playerOwner } from '../../../core/fabric';
import { textChannelsAt } from '../../../core/ir/text';
import { renderSession } from '../../../core/render/notifications';
import { registerPresentation } from '../../../core/render/presentation';
import type { CompiledContainer, CompiledScreen } from '../../../core/render/screens';
import {
  beginInteractiveTransaction, endInteractiveTransaction, noteSessionStart, setBuildRunner, setSessionRoot, triggerCleanup,
} from '../../../core/render/session';
import { ContainerScreenError } from '../../../core/types';
import type { FunctionComponent, JSX } from '../../../jsx';
import { allocate } from '../allocate';
import { buildContainerTree } from '../build';
import { MAX_LAYOUT, virtualCapacityError, VIRTUAL_SLOT_LIMIT } from '../contract';
import { cellFor } from '../runtime/cells';
import { type Written, writeChannels } from '../runtime/channels';
import { protocolItems } from '../runtime/items';
import { createLedger, inventoryOf, sweep, watchProtocolItems } from '../runtime/players';
import type { PollHost } from '../runtime/poll';
import { buttonSlots, reconcile, writeButtons } from '../runtime/reconcile';
import { containerView } from '../runtime/view';
import { createWatch, resync } from '../runtime/watch';
import { type VirtualContainerClose, virtualContainerApi } from './api';

/** Items retained for a disconnected player until their next spawn in this script session. */
const returned = new Map<string, ItemStack[]>();
let watchesReturns = false;
const watchedNamespaces = new Set<string>();

/** Validates allocation metadata before releasing a player's current presentation. */
export function virtualContainerDescriptor(record: CompiledScreen): CompiledContainer {
  const descriptor = record.container;

  if (descriptor === undefined || !Number.isInteger(descriptor.size) || descriptor.size < 1 || descriptor.size > VIRTUAL_SLOT_LIMIT) {
    throw virtualCapacityError(record.key, descriptor?.size ?? 0);
  }

  if (typeof descriptor.namespace !== 'string' || descriptor.namespace === ''
    || !Number.isInteger(descriptor.layoutId) || descriptor.layoutId < 1 || descriptor.layoutId > MAX_LAYOUT) {
    throw new ContainerScreenError(`Virtual screen "${record.key}" has invalid routing metadata. Recompile its registration.`);
  }

  return descriptor;
}

function returnItems(player: Player): void {
  const stacks = returned.get(player.id);

  if (stacks === undefined || !player.isValid) { return; }

  while (stacks.length > 0) {
    const stack = stacks[0];
    const inventory = inventoryOf(player);
    const remaining = inventory === undefined ? stack : inventory.addItem(stack);

    if (remaining !== undefined) {
      // Retain only the portion the inventory did not accept if spawning fails.
      stacks[0] = remaining;
      player.dimension.spawnItem(remaining, player.location);
    }

    stacks.shift();
  }

  returned.delete(player.id);
}

/** Presents a compiled virtual screen. Each presentation owns its container and hook state. */
export function presentVirtualContainer(
  root: JSX.Element | FunctionComponent,
  player: Player,
  record: CompiledScreen,
  isCurrentRequest: () => boolean,
  debug = false,
): boolean {
  const descriptor = virtualContainerDescriptor(record);
  const api = virtualContainerApi();
  const owner = playerOwner(player);
  const items = protocolItems(descriptor.namespace);
  const watch = createWatch();
  const written: Written = new Map();
  const native = api.manager.create({ size: descriptor.size, title: record.title });
  let allocation!: ReturnType<typeof allocate>;
  let handlers: ReturnType<typeof containerHandlers>;
  let opened = false;
  let finished = false;
  let closingHandler = false;
  let sessionId: number | undefined;
  let complete!: () => void;
  const closed = new Promise<void>((resolve) => { complete = resolve; });

  const ownsSession = (): boolean => !finished && isCurrentRequest()
    && renderSession(player.id)?.id === sessionId;

  const event = (reason?: string): ContainerEvent => ({
    player, host: player, container: host.cells, ...reason === undefined ? {} : { reason },
  });

  const build = (): void => {
    const tree = buildContainerTree(root, owner);
    const container = containerRoot(tree);

    if (containerHost(container)?.kind !== 'virtual') {
      throw new ContainerScreenError('A virtual-container registration must render `<Container virtual>`.');
    }

    textChannelsAt(tree, record.snapshot?.texts ?? []);
    allocation = allocate(tree, undefined, record.snapshot?.looks ?? []);

    if (allocation.size > VIRTUAL_SLOT_LIMIT) { throw virtualCapacityError(record.key, allocation.size); }

    if (allocation.size !== descriptor.size) {
      throw new ContainerScreenError(`Virtual screen "${record.key}" needs ${allocation.size} slots but was compiled for ${descriptor.size}. Recompile its layout.`);
    }

    handlers = containerHandlers(container);
  };

  const rerender = (): void => {
    if (!ownsSession()) { return; }

    if (getFibersForOwner(owner).some(fiber => !fiber.shouldRender)) {
      triggerCleanup(owner, true);

      return;
    }

    build();
    writeButtons(native, allocation.slots, items);
    writeChannels(native, allocation.channels, written, items);
    resync(native, watch, buttonSlots(allocation.slots));
  };

  const host: PollHost = {
    actor: player,
    container: native,
    host: player,
    viewers: [player],
    watch,
    ledger: createLedger(),
    items,
    drops: [],
    waiting: new Map(),
    get slots() { return allocation.slots; },
    get cells() { return containerView(() => (finished && !closingHandler ? undefined : native), allocation.slots, items, watch); },
    handle(run) {
      if (!ownsSession()) { return; }

      beginInteractiveTransaction(owner);

      try { run(); } finally { endInteractiveTransaction(owner); }

      rerender();
    },
    trace(label) {
      if (debug) { console.warn(`[core.ui] ${record.key} ${player.id}: ${label}`); }
    },
  };

  const stopChange = api.change.subscribe((change) => {
    if (change.container !== native || change.player.id !== player.id || !ownsSession() || !player.isValid) { return; }

    const entry = allocation.slots.find(candidate => candidate.slot === change.slot);

    if (entry === undefined) { return; }

    try {
      cellFor(entry.role).changed(host, entry, change.beforeItemStack, change.itemStack);
      sweep(player, items);
    } catch (error: unknown) {
      console.error(`[core.ui] virtual container change failed: ${String(error)}`);
      triggerCleanup(owner, true, 'error');
    }
  }, { containers: [native] });

  const finish = (close?: VirtualContainerClose): void => {
    if (finished) { return; }

    const current = sessionId !== undefined && renderSession(player.id)?.id === sessionId;

    try {
      finished = true;
      api.change.unsubscribe(stopChange);
      api.close.unsubscribe(stopClose);
      unregister();
      closingHandler = true;

      try {
        if (opened && player.isValid) { handlers?.onClose?.(event(close?.reason)); }
      } catch (error: unknown) {
        console.error(`[core.ui] virtual container close handler failed: ${String(error)}`);
      } finally {
        closingHandler = false;
      }

      // onClose may consume author cells. Return every real item it leaves behind.
      const stacks = returned.get(player.id) ?? [];

      for (let index = 0; index < native.size; index += 1) {
        const stack = native.getItem(index);

        if (stack !== undefined && !items.isOwned(stack)) { stacks.push(stack); }

        native.setItem(index, undefined);
      }

      if (stacks.length > 0) { returned.set(player.id, stacks); }

      if (player.isValid) {
        sweep(player, items);
        returnItems(player);
      }
    } catch (error: unknown) {
      console.error(`[core.ui] virtual container cleanup failed: ${String(error)}`);
    } finally {
      try {
        if (current && renderSession(player.id)?.id === sessionId) {
          triggerCleanup(owner, false, close?.reason === 'UserBusy' ? 'error' : 'dismissed');
        }
      } finally {
        complete();
      }
    }
  };

  const stopClose = api.close.subscribe((close) => {
    if (close.container === native && close.player.id === player.id) { finish(close); }
  }, { containers: [native] });

  const unregister = registerPresentation(player.id, () => {
    if (!opened) { finish(); } else { native.close(player); }

    return closed;
  });

  if (!watchesReturns) {
    watchesReturns = true;
    world.afterEvents.playerSpawn.subscribe(({ player: spawned }) => { returnItems(spawned); });
  }

  if (!watchedNamespaces.has(descriptor.namespace)) {
    watchProtocolItems(items);
    watchedNamespaces.add(descriptor.namespace);
  }

  try {
    noteSessionStart(player.id);
    setSessionRoot(owner, typeof root === 'function' ? { type: root, props: {} } : root, {
      key: record.key, title: record.title, snapshot: record.snapshot, debug,
      ...typeof root === 'function' ? {} : { params: root.props },
    });
    sessionId = renderSession(player.id)?.id;

    if (!isCurrentRequest()) {
      finish();

      return false;
    }

    build();
    reconcile(native, allocation, descriptor.layoutId, written, items);
    resync(native, watch, allocation.slots.map(entry => entry.slot));
    setBuildRunner(owner, rerender);
    native.open(player);
    opened = true;
    host.handle(() => { handlers.onOpen?.(event()); });

    return ownsSession();
  } catch (error: unknown) {
    if (opened) { native.close(player); } else { finish(); }

    throw error;
  }
}
