/// <reference types="node" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Container, Screen, registerCompiledScreen, renderSession, type FunctionComponent,
} from '@bedrock-core/ui-runtime';
import { compileScreen } from '../../../../ui-compiler/src/compile';
import { installVirtualContainers, virtualPlayer } from '../../../../ui-runtime/src/__fixtures__/virtualContainer';
import {
  __pendingShowCount, __resetFormMocks, __setDeferredShows,
} from '../../../../ui-runtime/src/__mocks__/@minecraft/server-ui';
import { currentLocation, historyOf, navigationSnapshot } from '../history';
import { back, closeUi, navigateAsync, setNavigator } from '../navigate';
import { Link } from '../../Link';

describe('virtual container navigation', () => {
  let api: ReturnType<typeof installVirtualContainers>;
  let player: ReturnType<typeof virtualPlayer>;
  const First: FunctionComponent = () => Container({ virtual: true });
  const Second: FunctionComponent = () => Container({ virtual: true });
  const Form: FunctionComponent = () => Screen({});

  beforeEach(() => {
    api = installVirtualContainers();
    player = virtualPlayer('virtual-navigation');
    __resetFormMocks();
    __setDeferredShows(true);
    setNavigator(undefined);
    registerCompiledScreen(First, compileScreen(First, { namespace: 'virtual_nav', name: 'first' }).registration!);
    registerCompiledScreen(Second, compileScreen(Second, { namespace: 'virtual_nav', name: 'second' }).registration!);
    registerCompiledScreen(Form, { key: 'virtual_nav:form', title: 'Form' });
  });

  afterEach(async () => {
    closeUi(player);

    for (const screen of api.screens) {
      for (const viewer of screen.viewers) { screen.finishClose(viewer); }
    }

    await Promise.resolve();
    await Promise.resolve();
    __resetFormMocks();
    api.restore();
  });

  it('navigates between virtual screens and reopens the previous destination with Back', async () => {
    expect(await navigateAsync('virtual_nav:first', player)).toBe(true);
    const next = navigateAsync('virtual_nav:second', player);

    expect(api.screens).toHaveLength(1);
    api.screens[0].finishClose(player);
    expect(await next).toBe(true);
    expect(historyOf(player.id)).toEqual(['virtual_nav:first']);
    expect(back(player)).toBe(true);
    api.screens[1].finishClose(player);
    await vi.waitFor(() => { expect(currentLocation(player)?.key).toBe('virtual_nav:first'); });
    expect(api.screens).toHaveLength(3);
  });

  it('waits for virtual closure before showing a form', async () => {
    await navigateAsync('virtual_nav:first', player);
    const form = navigateAsync('virtual_nav:form', player);

    expect(__pendingShowCount()).toBe(0);
    api.screens[0].finishClose(player);
    expect(await form).toBe(true);
    expect(__pendingShowCount()).toBe(1);
    expect(renderSession(player.id)?.screenKey).toBe('virtual_nav:form');
    expect(historyOf(player.id)).toEqual(['virtual_nav:first']);
  });

  it('follows a compiled Link through the native container button', async () => {
    const Linked: FunctionComponent = () => Container({ virtual: true, children: Link({ to: 'virtual_nav:second' }) });

    registerCompiledScreen(Linked, compileScreen(Linked, { namespace: 'virtual_nav', name: 'linked' }).registration!);
    await navigateAsync('virtual_nav:linked', player);
    const transport = api.screens[0].native.getItem(1)!;

    transport.amount -= 1;
    api.screens[0].change(player, 1, transport);
    expect(api.screens[0].closeRequests).toBe(1);
    api.screens[0].finishClose(player);
    await vi.waitFor(() => { expect(currentLocation(player)?.key).toBe('virtual_nav:second'); });
    expect(historyOf(player.id)).toEqual(['virtual_nav:linked']);
  });

  it('preserves history on replace and handles form to virtual transitions', async () => {
    await navigateAsync('virtual_nav:form', player);
    expect(await navigateAsync('virtual_nav:first', player)).toBe(true);
    expect(__pendingShowCount()).toBe(0);
    const replaced = navigateAsync('virtual_nav:second', player, { replace: true });

    api.screens[0].finishClose(player);
    expect(await replaced).toBe(true);
    expect(historyOf(player.id)).toEqual(['virtual_nav:form']);
  });

  it('drops a superseded destination while retaining the original history', async () => {
    await navigateAsync('virtual_nav:first', player);
    const outdated = navigateAsync('virtual_nav:second', player);
    const latest = navigateAsync('virtual_nav:form', player);

    api.screens[0].finishClose(player);
    expect(await outdated).toBe(false);
    expect(await latest).toBe(true);
    expect(api.screens).toHaveLength(1);
    expect(historyOf(player.id)).toEqual(['virtual_nav:first']);
  });

  it('closes the native container and clears navigation state', async () => {
    await navigateAsync('virtual_nav:first', player);
    closeUi(player);
    expect(api.screens[0].closeRequests).toBe(1);
    api.screens[0].finishClose(player);
    expect(renderSession(player.id)).toBeUndefined();
    expect(currentLocation(player)).toBeUndefined();
    expect(historyOf(player.id)).toEqual([]);
  });

  it('restores navigation when the client reports UserBusy after accepting an open request', async () => {
    await navigateAsync('virtual_nav:form', player);
    const before = navigationSnapshot(player);

    await navigateAsync('virtual_nav:first', player);
    api.screens[0].finishClose(player, 'UserBusy');
    expect(navigationSnapshot(player)).toEqual(before);
    expect(renderSession(player.id)).toBeUndefined();
  });

  it('restores navigation when the native open throws', async () => {
    await navigateAsync('virtual_nav:form', player);
    const before = navigationSnapshot(player);

    api.failOpen = 'ContainerScreenOpen';
    await expect(navigateAsync('virtual_nav:first', player)).rejects.toThrow('ContainerScreenOpen');
    expect(navigationSnapshot(player)).toEqual(before);
  });
});
