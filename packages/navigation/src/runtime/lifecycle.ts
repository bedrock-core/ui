import { observeRenderLifecycle, renderSession, screenMetadataFor } from '@bedrock-core/ui-runtime';
import { clearHistory, noteShown, openingLocation, restoreNavigation, type NavigationSnapshot } from './history';

let installed = false;
const opening = new Map<string, NavigationSnapshot>();
const failures = new Map<string, { readonly sessionId: number; readonly before: NavigationSnapshot }>();

/** Retains history for a virtual screen whose client can reject the native open asynchronously. */
export function expectNavigationRender(id: string, before: NavigationSnapshot): () => void {
  opening.set(id, before);

  return (): void => {
    if (opening.get(id) === before) { opening.delete(id); }
  };
}

/** Attaches navigation policy only when a navigation operation or component is used. */
export function ensureNavigationLifecycle(): void {
  if (installed) { return; }

  installed = true;
  observeRenderLifecycle((event) => {
    if (event.session.ownerKind !== 'player') { return; }

    const id = event.session.ownerId;

    if (event.type === 'ended') {
      const failed = failures.get(id);

      if (failed?.sessionId === event.session.id) { failures.delete(id); }

      if (renderSession(id) !== undefined) { return; }

      if (event.reason === 'error' && failed?.sessionId === event.session.id) {
        restoreNavigation(id, failed.before);

        return;
      }

      if (event.reason !== 'released' && openingLocation(id) === undefined) { clearHistory(id); }
    } else if (renderSession(id)?.id === event.session.id) {
      const before = opening.get(id);

      failures.delete(id);

      if (before !== undefined && event.session.screenKey !== undefined
        && screenMetadataFor(event.session.screenKey)?.kind === 'virtual') {
        failures.set(id, { sessionId: event.session.id, before });
      }

      noteShown(id, event.session.screenKey, event.session.params);
    }
  }, { replay: true });
}
