import { world } from '@minecraft/server';

/** Native presentations whose closure completes after pending inventory requests. */
const presentations = new Map<string, () => Promise<void>>();
const closing = new Map<string, Promise<void>>();
const requests = new Map<string, object>();
let watchingPlayers = false;

/** A newer render or explicit close invalidates delayed presentation work. */
export function beginRenderRequest(id: string): () => boolean {
  if (!watchingPlayers) {
    watchingPlayers = true;
    world.afterEvents.playerLeave.subscribe(({ playerId }) => { cancelRenderRequest(playerId); });
  }

  const request = {};

  requests.set(id, request);

  return (): boolean => requests.get(id) === request;
}

export function cancelRenderRequest(id: string): void {
  requests.delete(id);
}

/** Registers a native closer and returns a disposer specific to this presentation. */
export function registerPresentation(id: string, close: () => Promise<void>): () => void {
  presentations.set(id, close);

  return (): void => {
    if (presentations.get(id) === close) { presentations.delete(id); }
  };
}

/** Requests closure once and waits for the native host's completion event. */
export function closePresentation(id: string): Promise<void> | undefined {
  const pending = closing.get(id);

  if (pending !== undefined) { return pending; }

  const close = presentations.get(id);

  if (close === undefined) { return undefined; }

  const result = close().finally(() => {
    if (closing.get(id) === result) { closing.delete(id); }
  });

  closing.set(id, result);

  return result;
}

/** Whether opening another native screen requires releasing a container first. */
export function hasPresentation(id: string): boolean {
  return presentations.has(id) || closing.has(id);
}
