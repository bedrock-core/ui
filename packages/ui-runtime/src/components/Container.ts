import type { ContainerEvent } from '../core/events';
import { concreteRoots } from '../core/guards';
import { HostContext } from '../core/hostContext';
import { CONTAINER_TYPE } from '../core/roots';
import { ContainerScreenError } from '../core/types';
import type { FunctionComponent, JSX } from '../jsx';
import { type ControlProps, withControl } from './control';

/**
 * The host `type` emitted by {@link Container}. Container layouts compile ahead
 * of time. Virtual containers are presented through render(), and world hosts
 * are served through createContainerScreen().
 */
export { CONTAINER_TYPE };

/**
 * The native host of a compiled container screen. Virtual hosts are created
 * per player, and entity/block hosts identify a type placed in the world.
 */
export type ContainerHost = NativeContainerHost | { readonly kind: 'virtual' };

export interface NativeContainerHost {
  readonly kind: 'entity' | 'block';
  /** The entity type or the block type, e.g. `core:furnace`. */
  readonly type: string;
}

export interface ContainerProps extends ControlProps {
  /**
   * Opens an in-memory container for one player through render(). Requires the
   * beta virtual-container API. Exactly one of virtual, entity and block is used.
   * Remaining author items return to the player after onClose. On disconnect,
   * they remain in memory until the player next spawns in this script session.
   */
  virtual?: boolean;
  /** Native heading of a virtual container. Fixed when the container is created. */
  title?: string;
  /**
   * Type of the entity the screen opens from, e.g. `core:furnace`.
   */
  entity?: string;
  /**
   * Type of the block the screen opens from, e.g. `core:workbench`. The build
   * gives that block its container and stamps the layout key on it; a player
   * opens the screen by interacting with a placed one.
   *
   * @experimental Block containers are an experimental game feature.
   */
  block?: string;
  /**
   * Runs when the native open is requested. Virtual screens receive the player
   * as their host. World containers receive their entity or block.
   */
  onOpen?: (event: ContainerEvent) => void;
  /** Runs on native closure while the player is valid. Virtual author cells remain accessible during this callback. */
  onClose?: (event: ContainerEvent) => void;
  children?: JSX.Node;
}

/** What a built `<Container>` runs as viewers come and go. */
export interface ContainerHandlers {
  readonly onOpen?: (event: ContainerEvent) => void;
  readonly onClose?: (event: ContainerEvent) => void;
}

/**
 * Root that makes a screen a compiled container screen, the way `<Form>` makes
 * one a native modal. Its presence decides the backend: the tree is laid out
 * once at build time against the same canvas a form uses, baked into JSON UI,
 * and served by `createContainerScreen` on a world host or render() for a
 * virtual host. Live values travel through container slots afterwards.
 *
 * It is also the screen's own panel — every control prop applies, so a
 * `background` draws the frame and `padding`/`gap` lay the children out — and
 * it is the one place a container screen states what it opens from.
 */
export const Container: FunctionComponent<ContainerProps> = (
  { entity, block, virtual, title, onOpen, onClose, children, ...rest }: ContainerProps,
): JSX.Element => HostContext({
  value: 'chest',
  children: {
    type: CONTAINER_TYPE,
    props: {
      ...withControl(rest),
      __container: hostOf(entity, block, virtual),
      title,
      onOpen,
      onClose,
      children,
    },
  },
});

/** A stated host type, once the blanks are ruled out. */
const stated = (value: string | undefined): string | undefined =>
  (typeof value === 'string' && value !== '' ? value : undefined);

/**
 * The host a `<Container>` names.
 *
 * A screen opens from one thing, and which one decides everything downstream:
 * what the build stamps, which vanilla screen the layout is routed onto, and
 * which events the runtime listens for. Naming both, or neither, has no answer
 * — so it is refused here rather than resolved to whichever was checked first.
 *
 * @throws ContainerScreenError unless exactly one native host is declared.
 */
function hostOf(entity: string | undefined, block: string | undefined, virtual?: boolean): ContainerHost {
  const entityType = stated(entity);
  const blockType = stated(block);

  if (virtual === true) {
    if (entityType !== undefined || blockType !== undefined) {
      throw new ContainerScreenError('`<Container virtual>` cannot also name an entity or block.');
    }

    return { kind: 'virtual' };
  }

  if (entityType !== undefined && blockType !== undefined) {
    throw new ContainerScreenError(
      `\`<Container>\` names both an entity (${entityType}) and a block (${blockType}). `
      + 'A screen opens from one host: keep the one it belongs to and drop the other.',
    );
  }

  if (entityType !== undefined) {
    return { kind: 'entity', type: entityType };
  }

  if (blockType !== undefined) {
    return { kind: 'block', type: blockType };
  }

  throw new ContainerScreenError(
    '`<Container>` needs `entity` or `block`: the type of the entity or the block the screen '
    + 'opens from, e.g. `core:furnace`. The build sizes that host\'s container and the runtime '
    + 'serves the screen when a player interacts with it.',
  );
}

const isHandler = (value: unknown): value is (...args: unknown[]) => void => typeof value === 'function';

/**
 * The viewer handlers a built `<Container>` carries, read off the host element.
 * Who they are called with is the runtime's to check: it hands them a player
 * only after `typeId` says the entity that opened or closed the screen is one.
 */
export function containerHandlers(element: JSX.Element): ContainerHandlers {
  const { onOpen, onClose } = element.props;

  return {
    ...isHandler(onOpen) ? { onOpen } : {},
    ...isHandler(onClose) ? { onClose } : {},
  };
}

/** The host a built `<Container>` names, read off the host element. */
export function containerHost(element: JSX.Element): ContainerHost | undefined {
  const config = element.props.__container;

  if (typeof config !== 'object' || config === null || !('kind' in config)) {
    return undefined;
  }

  if (config.kind === 'virtual') { return { kind: 'virtual' }; }

  if (!('type' in config)) { return undefined; }

  const { kind, type } = config;

  if ((kind !== 'entity' && kind !== 'block') || typeof type !== 'string' || type === '') {
    return undefined;
  }

  return { kind, type };
}

/**
 * The `<Container>` a built tree renders at its root, or the reason it has
 * none. Providers and fragments above it are transparent, so they are looked
 * through the way every other pass looks through them.
 *
 * @throws ContainerScreenError when the tree does not render exactly one.
 */
export function containerRoot(tree: JSX.Element): JSX.Element {
  const roots = concreteRoots(tree);
  const [root] = roots;

  if (roots.length !== 1 || root === undefined || root.type !== CONTAINER_TYPE) {
    throw new ContainerScreenError(
      'A container screen must render exactly one `<Container>` at its root. The root '
      + 'is what makes the screen a compiled container screen, the way `<Form>` makes '
      + 'one a modal; put everything else inside it.',
    );
  }

  return root;
}
