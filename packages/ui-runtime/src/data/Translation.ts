import { currentI18n, type BoundI18n, type I18n, type TranslationResolver } from '@bedrock-core/i18n';
import type { FunctionComponent, JSX } from '../jsx';
import { createContext } from '../core/fabric/context';
import type { Owner } from '../core/fabric/owner';
import { getCurrentFiber } from '../core/fabric/registry';
import { presentationSource } from '../core/render/screens';
import { useContext, usePlayer } from '../hooks';

/** Locale lookup used by UI text and layout. A subtree can supply its own resolver. */
export const TranslationContext = createContext<TranslationResolver | null>(null);

type ScreenTranslations = Pick<I18n<unknown>, 'forPlayer' | 'resolve'>;
const screenTranslations = new WeakMap<FunctionComponent, ScreenTranslations>();

/** Attach the owning resource pack's translations to a compiled screen. */
export function registerScreenTranslations(screen: FunctionComponent, translations: ScreenTranslations): void {
  screenTranslations.set(screen, translations);
}

export function defaultResolverFor(owner: Owner, screen?: FunctionComponent): TranslationResolver | null {
  const instance = (screen && screenTranslations.get(presentationSource(screen))) ?? currentI18n();

  if (!instance) {
    return null;
  }

  return owner.kind === 'player' ? instance.forPlayer(owner.player).resolve : instance.resolve;
}

/** Bind the screen's locale lookup to its current viewer on each render. */
export const DefaultTranslations: FunctionComponent<{ owner: Owner; screen?: FunctionComponent }> = (
  { owner, screen, children }: { owner: Owner; screen?: FunctionComponent; children?: JSX.Node },
): JSX.Element => TranslationContext({ value: defaultResolverFor(owner, screen), children });

/**
 * THE translation hook — an addon's typed verbs bound to the viewing player
 * through the full locale chain:
 *
 *   const { t, key, raw, display } = useTranslation(i18n);
 *
 * Pass the addon's own `createI18n(bundle)` instance and the verbs keep its
 * full typing — selectors, interpolation arguments, plurals. Lives here (not
 * in `@bedrock-core/i18n`) because binding needs the fiber's player; the i18n
 * package stays hook-free for server-side code, which binds explicitly with
 * `i18n.forPlayer(player)`.
 */
export function useTranslation<R>(instance: I18n<R>): BoundI18n<R> {
  return instance.forPlayer(usePlayer());
}

/**
 * The ACTIVE resolver — sugar over `useContext(TranslationContext)`, which the
 * runtime always populates at the root (context is the ONE mechanism; a
 * provider in the tree shadows it). What `Text` detects keys and measures
 * with; components that build display strings themselves (Header trails,
 * MenuRow coloring) share it.
 */
export function useTranslationResolver(): TranslationResolver | null {
  // Outside an active fiber (a component invoked as a plain function — tests,
  // build tooling) there is no tree and no provider: resolve to null so
  // strings measure/paint literally instead of throwing.
  const [fiber] = getCurrentFiber();

  if (!fiber) {
    return null;
  }

  // eslint-disable-next-line core-hooks/rules-of-hooks -- The null branch has no active fiber and consumes no hook slots.
  return useContext(TranslationContext);
}
