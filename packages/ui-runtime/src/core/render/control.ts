import type { Player } from '@minecraft/server';
import { playerOwner } from '../fabric/owner';
import { triggerCleanup } from './session';
import type { RenderEndReason } from './notifications';
import { hasLiveChain, isRefreshPending, requestRefresh } from './session';
import { uiManager } from '@minecraft/server-ui';
import { renderSession } from './notifications';
import { cancelRenderRequest, closePresentation, hasPresentation } from './presentation';

export interface EndRenderOptions {
  /** Also closes the player's native forms or virtual container. Defaults to true. */
  readonly close?: boolean;
  /** Lifecycle reason supplied to observers. Defaults to closed. */
  readonly reason?: RenderEndReason;
}

/** Releases a player's render tree and session; a handoff can leave native forms open. */
export function endRender(player: Player, options: EndRenderOptions = {}): void {
  cancelRenderRequest(player.id);
  triggerCleanup(playerOwner(player), options.close !== false, options.reason ?? 'closed');
}

/** Releases a virtual presentation before an external host opens its next screen. */
export function releaseRender(player: Player): Promise<void> | undefined {
  if (!hasPresentation(player.id)) { return undefined; }

  endRender(player, { reason: 'released' });

  return closePresentation(player.id);
}

/** Re-presents the current root with its existing fibers after an external state change. */
export function refreshRender(player: Player): void {
  const owner = playerOwner(player);

  if (!hasLiveChain(owner)) { return; }

  const session = renderSession(owner.id)?.id;

  requestRefresh(owner);
  void Promise.resolve().then(() => {
    if (renderSession(owner.id)?.id === session && isRefreshPending(owner)) { uiManager.closeAllForms(player); }
  });
}
