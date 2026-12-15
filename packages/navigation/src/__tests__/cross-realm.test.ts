import { installDeclaration, stopInstallations } from '../../../../test/install';
import { stateFor } from './state';
import type { Declaration, Runtime } from '@bedrock-core/server-runtime';
import type { Player } from '@minecraft/server';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@bedrock-core/server-runtime/library', async () => (await import('../../../../test/mock-registries')).registryDeclarations());

const player = { id: 'cross-realm-player' } as Player;
const providers = new Map<string, { screens: { get(): unknown }; open(request: unknown): Promise<boolean> }>();
const datasets = new Map<string, Record<string, unknown>>();
const cleanups: (() => void)[] = [];
type RealmApi = typeof import('@bedrock-core/navigation') & Pick<typeof import('../runtime/history'), 'currentLocation' | 'navigationSnapshot'>
  & Pick<typeof import('../runtime/navigate'), 'clearPlayerNavigation' | 'setNavigator'>;
const realms: RealmApi[] = [];

async function realm(id: string) {
  // Each module instance has its own engine, as each Bedrock script realm does.
  vi.resetModules();

  const publicApi = await import('@bedrock-core/navigation');
  const { currentLocation, navigationSnapshot } = await import('../runtime/history');
  const { clearPlayerNavigation, setNavigator } = await import('../runtime/navigate');
  const api = { ...publicApi, currentLocation, navigationSnapshot, clearPlayerNavigation, setNavigator };
  const adapter = await import('@bedrock-core/navigation/core');
  const { world } = await import('@minecraft/server');

  vi.spyOn(world, 'getPlayers').mockReturnValue([player]);
  realms.push(api);
  const services = new Map<string, unknown>();
  const installations: (() => void)[] = [];
  const core: Runtime = {
    id, registered: true,
    registryFixture: {
      write: (registry: string, entries: Record<string, unknown> | undefined) => { if (entries === undefined) { datasets.delete(id + registry); } else { datasets.set(id + registry, entries); } },
      read: (owner: string, registry: string) => datasets.get(owner + registry),
    },
    service: (key: string) => services.get(key),
    provideService: (key: string, value: unknown) => services.set(key, value),
    install: (declaration: Declaration<unknown>) => { return installDeclaration(core, declaration, installations); },
    registry: {
      all: () => [...providers.keys()].map(owner => ({ id: owner })),
      get: (owner: string) => providers.has(owner) ? { id: owner } : undefined,
    },
    api: {
      provideModule: (_module: string, _shape: unknown, provided: { screens: { get(): unknown }; open(request: unknown): Promise<boolean> }) => {
        providers.set(id, provided);
        return () => { providers.delete(id); };
      },
      createModule: (owner: string) => ({
        screens: { get: () => providers.get(owner)?.screens.get() },
        open: (request: unknown) => Promise.resolve(providers.get(owner)?.open(request) ?? false),
      }),
    },
  } as unknown as Runtime;

  cleanups.push(() => {
    stopInstallations(installations);
    services.clear();
  });

  return { api, service: adapter.navigation(core) };
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) { cleanup(); }
  for (const api of realms) {
    api.clearPlayerNavigation(player.id);
    api.setNavigator(undefined);
  }

  realms.length = 0;
  providers.clear();
  datasets.clear();
  vi.restoreAllMocks();
});

it('round-trips the complete destination through two independent realm engines and Back', async () => {
  const a = await realm('realm-a');
  const b = await realm('realm-b');
  const openA = vi.fn(() => true);
  const openB = vi.fn(() => true);

  a.service.register({ key: 'ui-a:home', kind: 'custom', parameters: { id: { type: 'number' } } }, openA);
  b.service.register({ key: 'ui-b:detail', kind: 'custom', parameters: { id: { type: 'number' } } }, openB);
  expect(a.api.navigate).not.toBe(b.api.navigate);
  expect(await a.api.navigateAsync('ui-a:home', player, { params: { id: 7 }, checkpoint: { navigatorStates: { catalog: stateFor('catalog', 'home', 'detail') } } })).toBe(true);
  expect(await a.api.navigateAsync('ui-b:detail', player, { params: { id: 9 } })).toBe(true);
  expect(a.api.navigationSnapshot(player)).toEqual({ history: [] });
  expect(b.api.navigationSnapshot(player)).toEqual({
    current: { key: 'ui-b:detail', params: { id: 9 } },
    history: [{ key: 'ui-a:home', params: { id: 7 }, navigatorStates: { catalog: stateFor('catalog', 'home', 'detail') } }],
  });

  expect(b.api.back(player)).toBe(true);
  await vi.waitFor(() => {
    expect(a.api.currentLocation(player)).toEqual({ key: 'ui-a:home', params: { id: 7 }, navigatorStates: { catalog: stateFor('catalog', 'home', 'detail') } });
    expect(b.api.navigationSnapshot(player)).toEqual({ history: [] });
  });
  expect(a.api.navigationSnapshot(player).history).toEqual([]);
  expect(openA).toHaveBeenCalledTimes(2);
  expect(openB).toHaveBeenCalledTimes(1);
});

it('opens a new root across realms and preserves the source history if the host rejects it', async () => {
  const a = await realm('root-a');
  const b = await realm('root-b');
  const openB = vi.fn(() => b.api.navigationSnapshot(player).history.length === 0);

  a.service.register({ key: 'root-a:menu', kind: 'custom' }, () => true);
  a.service.register({ key: 'root-a:guide', kind: 'custom' }, () => true);
  b.service.register({ key: 'root-b:guide', kind: 'custom' }, openB);
  await a.api.navigateAsync('root-a:menu', player);
  await a.api.navigateAsync('root-a:guide', player, { checkpoint: { navigatorStates: { guide: stateFor('guide', 'index', 'article') } } });
  const before = a.api.navigationSnapshot(player);

  expect(before.history).toEqual([{ key: 'root-a:menu' }]);
  openB.mockReturnValueOnce(false);
  expect(await a.api.navigateAsync('root-b:guide', player, { resetHistory: true })).toBe(false);
  expect(a.api.navigationSnapshot(player)).toEqual(before);
  expect(await a.api.navigateAsync('root-b:guide', player, { resetHistory: true })).toBe(true);
  expect(b.api.navigationSnapshot(player)).toEqual({ current: { key: 'root-b:guide' }, history: [] });
  expect(b.api.back(player)).toBe(false);
});

it('waits for the source virtual container to close before opening another realm', async () => {
  const a = await realm('virtual-realm-a');
  const runtime = await import('@bedrock-core/ui-runtime');
  const { installVirtualContainers, virtualPlayer } = await import('../../../ui-runtime/src/__fixtures__/virtualContainer');
  const native = installVirtualContainers();

  Object.assign(player, virtualPlayer(player.id));
  const Virtual = () => runtime.Container({ virtual: true });

  runtime.registerCompiledScreen(Virtual, {
    key: 'virtual-a:inventory', kind: 'virtual', title: '',
    container: { namespace: 'virtual_a', layoutId: 1, size: 1 },
  });
  a.service.register({ key: 'virtual-a:inventory', kind: 'virtual' }, viewer => runtime.render(Virtual, viewer));

  const b = await realm('virtual-realm-b');
  const openB = vi.fn(() => true);

  b.service.register({ key: 'virtual-b:destination', kind: 'custom' }, openB);

  try {
    expect(await a.api.navigateAsync('virtual-a:inventory', player)).toBe(true);
    const opening = a.api.navigateAsync('virtual-b:destination', player);

    expect(native.screens[0].closeRequests).toBe(1);
    expect(openB).not.toHaveBeenCalled();
    native.screens[0].finishClose(player);
    expect(await opening).toBe(true);
    expect(openB).toHaveBeenCalledTimes(1);
    expect(a.api.navigationSnapshot(player)).toEqual({ history: [] });
    expect(b.api.navigationSnapshot(player).history).toEqual([{ key: 'virtual-a:inventory' }]);
  } finally {
    runtime.endRender(player);

    for (const screen of native.screens) {
      for (const viewer of screen.viewers) { screen.finishClose(viewer); }
    }

    native.restore();
  }
});
