import type { Container as NativeContainer, ItemStack, Player } from '@minecraft/server';
import { Container, MockSignal, world } from '../__mocks__/@minecraft/server';
import type { VirtualContainer, VirtualContainerChange, VirtualContainerClose } from '../hosts/chest/virtual/api';

export function virtualPlayer(id: string): Player & { inventory: NativeContainer } {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the mock implements the container operations used by the runtime
  const inventory = new Container(36) as unknown as NativeContainer;
  const cursor = { item: undefined as ItemStack | undefined, clear(): void { this.item = undefined; } };

  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- a test player supplies only the native members exercised by container sessions
  return {
    id, name: id, typeId: 'minecraft:player', isValid: true, inventory,
    inputPermissions: { isPermissionCategoryEnabled: () => true, setPermissionCategory: () => undefined },
    location: { x: 0, y: 64, z: 0 }, dimension: { spawnItem: () => undefined },
    getComponent: (type: string): unknown => {
      if (type === 'minecraft:inventory') { return { container: inventory }; }

      return type === 'minecraft:cursor_inventory' ? cursor : undefined;
    },
  } as unknown as Player & { inventory: NativeContainer };
}

export interface NativeVirtualScreen {
  readonly native: VirtualContainer;
  readonly viewers: Set<Player>;
  closeRequests: number;
  finishClose(player: Player, reason?: string): void;
  change(player: Player, slot: number, stack?: ItemStack): void;
}

/** Native requests and client completion are separate so tests can exercise transition races. */
export function installVirtualContainers(): {
  screens: NativeVirtualScreen[];
  restore(): void;
  failOpen?: string;
} {
  const change = new MockSignal<VirtualContainerChange>();
  const close = new MockSignal<VirtualContainerClose>();
  const original = Object.getOwnPropertyDescriptor(world, 'virtualContainerManager');
  const screens: NativeVirtualScreen[] = [];
  const harness = {
    screens,
    failOpen: undefined as string | undefined,
    restore(): void {
      if (original === undefined) { Reflect.deleteProperty(world, 'virtualContainerManager'); } else { Object.defineProperty(world, 'virtualContainerManager', original); }

      Reflect.deleteProperty(world.afterEvents, 'virtualContainerItemChange');
      Reflect.deleteProperty(world.afterEvents, 'virtualContainerClose');
    },
  };

  Object.defineProperty(world, 'virtualContainerManager', {
    configurable: true,
    value: {
      create({ size, title = '' }: { size: number; title?: string }): VirtualContainer {
        const container = new Container(size);
        const viewers = new Set<Player>();
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the mock container plus these methods supplies the beta native surface
        const native = Object.assign(container, {
          title,
          open(player: Player): void {
            if (harness.failOpen !== undefined) { throw new Error(harness.failOpen); }

            viewers.add(player);
          },
          close(): number {
            screen.closeRequests += 1;

            return viewers.size;
          },
          getViewers: (): Player[] => [...viewers],
        }) as unknown as VirtualContainer;
        const screen: NativeVirtualScreen = {
          native, viewers, closeRequests: 0,
          finishClose(player, reason = 'ServerClosed') {
            viewers.delete(player);
            close.__emit({ container: native, player, reason, items: Array.from({ length: size }, (_, slot) => native.getItem(slot)) });
          },
          change(player, slot, stack) {
            const beforeItemStack = native.getItem(slot);

            native.setItem(slot, stack);
            change.__emit({ container: native, player, slot, beforeItemStack, itemStack: stack });
          },
        };

        screens.push(screen);

        return native;
      },
    },
  });
  Object.assign(world.afterEvents, { virtualContainerItemChange: change, virtualContainerClose: close });

  return harness;
}
