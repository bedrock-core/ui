import { ItemStack } from '@minecraft/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installVirtualContainers, virtualPlayer } from '../../../__fixtures__/virtualContainer';
import { world } from '../../../__mocks__/@minecraft/server';
import { Button } from '../../../components/Button';
import { Container } from '../../../components/Container';
import { Slot } from '../../../components/Slot';
import { Text } from '../../../components/Text';
import type { ContainerEvent } from '../../../core/events';
import { playerOwner, getFibersForOwner } from '../../../core/fabric';
import { endRender } from '../../../core/render/control';
import { render } from '../../../core/render/lifecycle';
import { renderSession } from '../../../core/render/notifications';
import { registerCompiledScreen } from '../../../core/render/screens';
import { useExit, useState } from '../../../hooks';
import type { FunctionComponent } from '../../../jsx';
import { TEXT_NAME_PREFIX } from '../text';

describe('virtual container presentations', () => {
  let api: ReturnType<typeof installVirtualContainers>;
  let player: ReturnType<typeof virtualPlayer>;
  const onOpen = vi.fn<(event: ContainerEvent) => void>();
  const onClose = vi.fn<(event: ContainerEvent) => void>();
  const onInsert = vi.fn();

  const Screen: FunctionComponent = () => {
    const [count, setCount] = useState(0);

    return Container({ virtual: true, onOpen, onClose, children: [
      Button({ onPress: () => setCount(value => value + 1) }),
      Slot({ name: 'storage', onInsert }),
      Text({ maxLength: 8, children: `Count ${count}` }),
    ] });
  };

  const register = (screen: FunctionComponent, key: string): void => {
    registerCompiledScreen(screen, {
      key, kind: 'virtual', title: 'Inventory', container: { namespace: 'virtual', layoutId: 12, size: 4 },
      snapshot: { texts: [0], looks: [], shape: '', vis: [] },
    });
  };

  beforeEach(() => {
    api = installVirtualContainers();
    player = virtualPlayer('virtual-player');
    onOpen.mockReset(); onClose.mockReset(); onInsert.mockReset();
    register(Screen, 'virtual:inventory');
  });

  afterEach(async () => {
    endRender(player);

    for (const screen of api.screens) {
      for (const viewer of screen.viewers) { screen.finishClose(viewer); }
    }

    await Promise.resolve();
    await Promise.resolve();
    api.restore();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('allocates a player-owned screen and dispatches native item and button events', () => {
    expect(render(Screen, player)).toBe(true);
    const screen = api.screens[0];

    expect(screen.native.size).toBe(4);
    expect(screen.native.title).toBe('Inventory');
    expect(renderSession(player.id)).toMatchObject({ ownerKind: 'player', screenKey: 'virtual:inventory' });
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ player, host: player }));
    screen.change(player, 2, new ItemStack('minecraft:stone', 3));
    expect(onInsert).toHaveBeenCalledWith(expect.objectContaining({ player, host: player }));

    const transport = screen.native.getItem(1)!;

    transport.amount -= 1;
    screen.change(player, 1, transport);
    expect(screen.native.getItem(3)?.nameTag).toBe(`${TEXT_NAME_PREFIX}Count 1`);
  });

  it('updates author cells without generating player-change handlers', () => {
    render(Screen, player);
    const event = onOpen.mock.calls[0][0];

    event.container.setItem('storage', new ItemStack('minecraft:diamond', 2));
    expect(api.screens[0].native.getItem(2)?.typeId).toBe('minecraft:diamond');
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('attributes every button press in a native stack change', () => {
    render(Screen, player);
    const screen = api.screens[0];
    const transport = screen.native.getItem(1)!;

    transport.amount -= 3;
    screen.change(player, 1, transport);
    expect(screen.native.getItem(3)?.nameTag).toBe(`${TEXT_NAME_PREFIX}Count 3`);
  });

  it('waits for native close completion before opening another container', async () => {
    render(Screen, player);
    const previous = api.screens[0];
    const next = render(Screen, player);

    expect(next).toBeInstanceOf(Promise);
    expect(previous.closeRequests).toBe(1);
    expect(api.screens).toHaveLength(1);
    previous.finishClose(player);
    expect(await next).toBe(true);
    expect(api.screens).toHaveLength(2);
    expect(renderSession(player.id)?.screenKey).toBe('virtual:inventory');
  });

  it('cancels a superseded open while the preceding screen closes', async () => {
    render(Screen, player);
    const first = render(Screen, player);
    const last = render(Screen, player);

    api.screens[0].finishClose(player);
    expect(await first).toBe(false);
    expect(await last).toBe(true);
    expect(api.screens).toHaveLength(2);
  });

  it('cancels a pending open on an explicit close', async () => {
    render(Screen, player);
    const pending = render(Screen, player);

    endRender(player);
    api.screens[0].finishClose(player);
    expect(await pending).toBe(false);
    expect(api.screens).toHaveLength(1);
    expect(renderSession(player.id)).toBeUndefined();
    expect(getFibersForOwner(playerOwner(player))).toHaveLength(0);
  });

  it('returns real items after onClose consumes any cells it owns', () => {
    onClose.mockImplementation(({ container }) => { container.setItem('storage', undefined); });
    render(Screen, player);
    api.screens[0].change(player, 2, new ItemStack('minecraft:stone', 3));
    api.screens[0].finishClose(player, 'PlayerClosed');
    expect(onClose).toHaveBeenCalledWith(expect.objectContaining({ reason: 'PlayerClosed' }));
    expect(player.inventory.emptySlotsCount).toBe(player.inventory.size);
    expect(renderSession(player.id)).toBeUndefined();
  });

  it('returns remaining items when the player dismisses the screen', () => {
    render(Screen, player);
    api.screens[0].change(player, 2, new ItemStack('minecraft:diamond', 3));
    api.screens[0].finishClose(player, 'PlayerClosed');
    expect(player.inventory.getItem(0)).toMatchObject({ typeId: 'minecraft:diamond', amount: 3 });
  });

  it('invalidates author views after the native close callback', () => {
    render(Screen, player);
    const cells = onOpen.mock.calls[0][0].container;

    api.screens[0].finishClose(player, 'PlayerClosed');
    expect(cells.isValid).toBe(false);
  });

  it('completes a pending transition even if onClose throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    onClose.mockImplementation(() => { throw new Error('close handler'); });
    render(Screen, player);
    api.screens[0].change(player, 2, new ItemStack('minecraft:diamond', 3));
    const next = render(Screen, player);

    api.screens[0].finishClose(player);
    expect(await next).toBe(true);
    expect(player.inventory.getItem(0)).toMatchObject({ typeId: 'minecraft:diamond', amount: 3 });
  });

  it('closes the native presentation when useExit runs inside an interactive handler', () => {
    const Exiting: FunctionComponent = () => {
      const exit = useExit();

      return Container({ virtual: true, children: Button({ onPress: () => exit() }) });
    };

    registerCompiledScreen(Exiting, { key: 'virtual:exit', kind: 'virtual', title: '',
      container: { namespace: 'virtual', layoutId: 3, size: 2 } });
    render(Exiting, player);
    const transport = api.screens[0].native.getItem(1)!;

    transport.amount -= 1;
    api.screens[0].change(player, 1, transport);
    expect(api.screens[0].closeRequests).toBe(1);
    expect(renderSession(player.id)).toBeUndefined();
  });

  it('removes dropped protocol items while preserving real drops', async () => {
    vi.useFakeTimers();
    render(Screen, player);
    const remove = vi.fn();

    world.afterEvents.entitySpawn.__emit({ cause: 'Spawned', entity: {
      typeId: 'minecraft:item', isValid: true, remove,
      getComponent: () => ({ itemStack: api.screens[0].native.getItem(1) }),
    } });
    expect(remove).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(50);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('retains disconnected-player items until their next spawn', () => {
    render(Screen, player);
    api.screens[0].change(player, 2, new ItemStack('minecraft:emerald', 2));
    Object.assign(player, { isValid: false });
    world.afterEvents.playerLeave.__emit({ playerId: player.id, playerName: player.name });
    api.screens[0].finishClose(player, 'PlayerLeft');
    expect(renderSession(player.id)).toBeUndefined();
    expect(getFibersForOwner(playerOwner(player))).toHaveLength(0);

    const rejoined = virtualPlayer(player.id);

    world.afterEvents.playerSpawn.__emit({ player: rejoined, initialSpawn: true });
    expect(rejoined.inventory.getItem(0)).toMatchObject({ typeId: 'minecraft:emerald', amount: 2 });
  });

  it('cleans up a failed open and allows recovery', () => {
    api.failOpen = 'ContainerScreenOpen';
    expect(() => render(Screen, player)).toThrow('ContainerScreenOpen');
    expect(renderSession(player.id)).toBeUndefined();
    expect(getFibersForOwner(playerOwner(player))).toHaveLength(0);
    api.failOpen = undefined;
    expect(render(Screen, player)).toBe(true);
  });

  it('rejects an oversized registration before creating a native container', () => {
    const Oversized: FunctionComponent = () => Container({ virtual: true });

    registerCompiledScreen(Oversized, { key: 'virtual:oversized', kind: 'virtual', title: '',
      container: { namespace: 'virtual', layoutId: 1, size: 55 } });
    expect(() => render(Oversized, player)).toThrow('1..54');
    expect(api.screens).toHaveLength(0);
  });

  it('keeps each player in a separate container', () => {
    const second = virtualPlayer('second-virtual-player');

    render(Screen, player);
    render(Screen, second);
    api.screens[0].change(player, 2, new ItemStack('minecraft:stone', 1));
    expect(api.screens[1].native.getItem(2)).toBeUndefined();
    endRender(second);
    api.screens[1].finishClose(second);
  });

  it('reports the missing beta API before replacing another render', () => {
    api.restore();
    expect(() => render(Screen, player)).toThrow('beta @minecraft/server API');
    expect(api.screens).toHaveLength(0);
  });
});
