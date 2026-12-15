import type { Player } from '@minecraft/server';
import { uiManager } from '@minecraft/server-ui';
import { registerNativeComponents } from '../../components';
import { DefaultTranslations } from '../../data/Translation';
import type { FunctionComponent, JSX } from '../../jsx';
import { playerOwner } from '../fabric';
import { present } from './present';
import { compiledKeyOf, compiledSnapshotOf, compiledTitleOf, compiledRecordOf } from './screens';
import { transitionScreen } from './transitions';
import type { TransitionSelection } from '../../components/transition';
import { beginRenderRequest, closePresentation } from './presentation';
import { presentVirtualContainer, virtualContainerDescriptor } from '../../hosts/chest/virtual/session';
import { renderSession } from './notifications';
import { virtualContainerApi } from '../../hosts/chest/virtual/api';
import {
  beginPresentChain,
  consumeSwap,
  consumeRefresh, isRefreshPending,
  endPresentChain,
  getSessionCompiled,
  getSessionRoot,
  hasLiveChain,
  isChainCurrent,
  isSwapPending,
  requestSwap,
  type SessionCompiled,
  setBuildRunner,
  setSessionRoot,
  triggerCleanup, noteSessionStart } from './session';
import { buildTree, cleanupComponentTree } from './tree';
import { UncompiledScreenError } from '../types';

export interface RenderOptions {
  /** Select the size and arrival motion of a compiled form for this presentation. */
  transition?: TransitionSelection;
  /**
   * Diff every present of a compiled screen against the snapshot its build
   * recorded, and warn on drift: a baked prop that changed, a shape that no
   * longer matches, a live string past its reservation. The runtime half of
   * the liveness guard — probing at build cannot see a threshold no probe
   * crossed, so this is where such a miss becomes loud instead of silent.
   */
  debug?: boolean;
}

/**
 * Shows a screen to one player and keeps it shown across its state changes.
 *
 * A screen is drawn from the pack, by the title its compiled layout is picked
 * by. So a screen has to BE compiled — a `*.screen.tsx` under `BP/scripts`, or
 * one of the screens a build compiles from what the addon declared — and a root
 * the build never saw is refused here rather than drawn some other way.
 *
 * Plain-data root props are copied to immutable session metadata so navigation
 * can reopen them. Props containing callbacks or model instances stay local.
 *
 * @returns Acceptance of the native presentation request. When a virtual
 *   container must close first, resolves after closure and returns false if a
 *   newer render or explicit close superseded this request.
 */
export function render(
  root: JSX.Element | FunctionComponent,
  player: Player,
  options: RenderOptions = {},
): boolean | Promise<boolean> {
  const record = compiledRecordOf(root);

  if (options.transition !== undefined && record?.snapshot?.transitions) {
    if (typeof root === 'function') { root = transitionScreen(root, options.transition); } else if (typeof root.type === 'function') { root = { ...root, type: transitionScreen(root.type, options.transition) }; }
  }

  if (compiledTitleOf(root) === undefined) {
    // Preserve the synchronous validation and diagnostic of the form renderer.
    renderForm(root, player, options);
  }

  if (record?.kind === 'virtual') {
    virtualContainerApi();
    virtualContainerDescriptor(record);
  }

  const isCurrent = beginRenderRequest(player.id);
  const previousSession = renderSession(player.id)?.id;
  const closing = closePresentation(player.id);

  const show = (): boolean => {
    if (!isCurrent() || player.isValid === false) { return false; }

    if (record?.kind === 'virtual') {
      triggerCleanup(playerOwner(player), true, 'released');

      if (!isCurrent()) { return false; }

      return presentVirtualContainer(root, player, record, isCurrent, options.debug);
    }

    renderForm(root, player, options);

    return true;
  };

  if (closing !== undefined) {
    if (renderSession(player.id)?.id === previousSession) { triggerCleanup(playerOwner(player), false, 'released'); }

    return closing.then(show).catch((error: unknown): false => {
      console.error(`[ui-runtime] cannot present the next screen: ${String(error)}`);

      return false;
    });
  }

  return show();
}

function renderForm(
  root: JSX.Element | FunctionComponent,
  player: Player,
  options: RenderOptions = {},
): void {
  // Ensure the built-in native components are registered before the first build/
  // serialize. Idempotent — safe to call on every render.
  registerNativeComponents();

  // A form belongs to the player it is shown to: that is what its fibers and
  // session are keyed by, and what its hooks may reach.
  const owner = playerOwner(player);

  // Whether the build compiled this screen. Read from the component itself,
  // before it is wrapped for translations, because the component is the only
  // thing both halves of the build hold in common.
  const compiledTitle = compiledTitleOf(root);

  if (compiledTitle === undefined) {
    throw new UncompiledScreenError(
      `render(): this screen was not compiled, so there is no layout in the pack to show it with. `
      + `Write the screen as a \`*.screen.tsx\` inside the behavior pack, enable the ui-compiler stage, `
      + `and run the compiled script entry so the build's registrations load.`,
    );
  }

  // Stored with the root: a later render() swaps a different root into this
  // chain, and each pass shows whatever root it finds the way THAT root was
  // compiled.
  const shown: SessionCompiled = { key: compiledKeyOf(root), title: compiledTitle, snapshot: compiledSnapshotOf(root), debug: options.debug === true,
    ...typeof root === 'function' ? {} : { params: root.props } };

  // Convert function component to JSX element if needed, then wrap it so
  // TranslationContext is populated at every root — the default i18n
  // instance's resolver, bound to this player, re-derived each build pass.
  const element: JSX.Element = typeof root === 'function' ? { type: root, props: {} } : root;
  const userRoot = shown.snapshot?.transitions
    ? { ...element, props: { ...element.props, transitionSize: shown.snapshot.transitions.initial } }
    : element;
  const rootElement: JSX.Element = {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the expander invokes the wrapper with exactly these props
    type: DefaultTranslations as FunctionComponent,
    props: { owner, screen: typeof userRoot.type === 'function' ? userRoot.type : undefined, children: userRoot },
  };

  // ── Supersede: a present chain is already live for this player. Swap the new
  // app into it instead of spawning a competing chain — one UI slot per player.
  if (hasLiveChain(owner)) {
    // The old app dies NOW: hook cleanups run and its fibers leave the registry,
    // so the chain's next verdict/build sees only the new app — no dead-fiber
    // 'cleanup' poisoning, no hook-state bleed between same-named roots, no stale
    // exit flag blocking background passes. Only THIS player's fibers are touched.
    cleanupComponentTree(owner);

    // A hook cleanup may have called exit() outside a transaction, tearing the
    // whole session down mid-swap. Fall through to a fresh start in that case.
    if (hasLiveChain(owner)) {
      setSessionRoot(owner, rootElement, shown);

      if (getSessionRoot(owner) !== rootElement) { return; }

      setBuildRunner(owner, () => {
        buildTree(rootElement, owner, compiledTitle !== undefined);
      });
      requestSwap(owner);

      uiManager.closeAllForms(player);

      return;
    }
  }

  // ── Fresh start: first render, post-cleanup, or the swap above collapsed.
  // Wipe any fibers a dead session left behind (a 'none' verdict or a crashed
  // build) so a different app can never resurrect their hook state through the
  // player-scoped fiber ids.
  noteSessionStart(player.id);
  cleanupComponentTree(owner);

  // Register this player's session root and a background build runner
  setSessionRoot(owner, rootElement, shown);

  if (getSessionRoot(owner) !== rootElement) { return; }

  setBuildRunner(owner, () => {
    buildTree(rootElement, owner, compiledTitle !== undefined);
  });

  const token = beginPresentChain(owner);

  // Build and present one snapshot, then re-enter on the outcome. The root is
  // read fresh from the session each pass so a swapped-in app is picked up.
  const presentOnce = (): void => {
    if (!isChainCurrent(owner, token)) {
      return;
    }

    const rootNow = getSessionRoot(owner);

    if (!rootNow) {
      endPresentChain(owner, token);

      return;
    }

    // Normally a no-op (the swap already wiped at render() time); corrects the
    // pathological case of a swap landing while the old app was mid-build.
    if (consumeSwap(owner)) {
      cleanupComponentTree(owner);
    }

    consumeRefresh(owner);

    const current = getSessionCompiled(owner);
    // A handoff swapped another root into this chain, and that root's own title
    // is what shows it. It went through the same refusal above, so falling back
    // to this render's title is only for a chain that has not been swapped.
    const title = current.title ?? compiledTitle;
    let tree: JSX.Element;

    try {
      tree = buildTree(rootNow, owner, true);
    } catch (err: unknown) {
      console.error(`[ui-runtime] buildTree error: ${String(err)}`);

      // Tear down rather than stranding the player input-locked on a session
      // whose chain just died.
      endPresentChain(owner, token);
      triggerCleanup(owner, false, 'error');

      return;
    }

    present(player, tree, title, { snapshot: current.snapshot, debug: current.debug })
      .then((result) => {
        // Superseded or torn down while the form was up — this outcome is void.
        if (!isChainCurrent(owner, token)) {
          return;
        }

        // A pending swap absorbs ANY outcome: the close that produced it was
        // programmatic (app handoff), not the player dismissing.
        if (isSwapPending(owner) || isRefreshPending(owner)) {
          presentOnce();

          return;
        }

        if (result === 'present') {
          // Another snapshot requested; rebuild and present again immediately
          presentOnce();

          return;
        }

        endPresentChain(owner, token);

        if (result === 'cleanup') {
          triggerCleanup(owner, false, 'dismissed');
        }
        // none: do nothing; user dismissed without callbacks
      })
      .catch((err: unknown) => {
        console.error(`[ui-runtime] present error: ${String(err)}`);

        if (!isChainCurrent(owner, token)) {
          return;
        }

        endPresentChain(owner, token);

        try {
          triggerCleanup(owner, false, 'error');
        } catch {
          // Best effort — the player is likely gone (PlayerQuit).
        }
      });
  };

  // Kick off initial present
  presentOnce();
}
