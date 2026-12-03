import { type Container, type ItemStack, type Player, world } from '@minecraft/server';
import { ContainerScreenError } from '../../../core/types';

/** Structural beta API surface, compatible with projects using stable server declarations. */
export interface VirtualContainer extends Container {
  readonly title: string;
  open(player: Player): void;
  close(player?: Player): number;
  getViewers(): Player[];
}

export interface VirtualContainerChange {
  readonly container: VirtualContainer;
  readonly player: Player;
  readonly slot: number;
  readonly beforeItemStack?: ItemStack;
  readonly itemStack?: ItemStack;
}

export interface VirtualContainerClose {
  readonly container: VirtualContainer;
  readonly player: Player;
  readonly reason: string;
  readonly items: readonly (ItemStack | undefined)[];
}

interface Signal<T> {
  subscribe(callback: (event: T) => void, options?: { containers: VirtualContainer[] }): (event: T) => void;
  unsubscribe(callback: (event: T) => void): void;
}

export interface VirtualContainerApi {
  readonly manager: { create(options: { size: number; title?: string }): VirtualContainer };
  readonly change: Signal<VirtualContainerChange>;
  readonly close: Signal<VirtualContainerClose>;
}

/** Resolves beta members only when a virtual screen is requested. */
export function virtualContainerApi(): VirtualContainerApi {
  const manager: unknown = Reflect.get(world, 'virtualContainerManager');
  const change: unknown = Reflect.get(world.afterEvents, 'virtualContainerItemChange');
  const close: unknown = Reflect.get(world.afterEvents, 'virtualContainerClose');

  if (manager === undefined || change === undefined || close === undefined) {
    throw new ContainerScreenError('Virtual containers require Minecraft Preview 26.70.24 or later and the beta @minecraft/server API. Enable Beta APIs in the world and request the beta module version in the behavior pack manifest.');
  }

  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- optional native members use the documented beta API contract
  return { manager, change, close } as VirtualContainerApi;
}
