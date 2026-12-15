import type { ClientAction } from '../core/client-action';
import { isContainerExit } from '../core/fabric/exit';
import type { PressEvent } from '../core/events';
import { FunctionComponent, JSX } from '../jsx';
import { ControlProps, resolveStateBackgrounds, StateBackgroundProps, withControl } from './control';
import { isClientPress } from '../hooks/useClientState';
import { Swap } from './Swap';
import { Panel } from './Panel';

/** The host `type` emitted by {@link Button}. */
export const BUTTON_TYPE = 'button';

export interface ButtonProps extends ControlProps, StateBackgroundProps {
  /** Named screen motion to start alongside this press. */
  transition?: string;
  children?: JSX.Node;
  /**
   * A server handler receives the player who pressed. On a screen an entity
   * owns, `event.host` is that entity. A client action requires a compiled screen.
   */
  onPress?: ((event: PressEvent) => unknown | Promise<unknown>) | ClientAction;
  /**
   * Draw the press around what its children draw rather than in the box the
   * layout solved, so it covers exactly the glyphs the client shows — whichever
   * language it shows them in. For a link inside a line of text in a
   * `<Panel stack>`, whose children hug their own glyphs; compiled forms only.
   */
  hug?: boolean;
  /** Extra clickable pixels on every side, outside the layout and background. Must be finite and nonnegative. */
  hitSlop?: number;
  // state textures serialize at [1024-1106] hover / [1107-1189] pressed /
  // [1190-1272] locked, resolved by the shared `state ?? base ?? unstyled` rule
}

export const Button: FunctionComponent<ButtonProps> = ({ onPress, backgroundHover, backgroundPressed, backgroundLocked, hug, hitSlop, children, ...rest }: ButtonProps): JSX.Element => {
  if (hitSlop !== undefined && (!Number.isFinite(hitSlop) || hitSlop < 0)) {
    throw new RangeError('Button hitSlop must be a finite nonnegative number.');
  }

  const states = resolveStateBackgrounds({ background: rest.background, backgroundHover, backgroundPressed, backgroundLocked });

  if (isClientPress(onPress)) {
    const face = (background: string): JSX.Element => Panel({ width: '100%', height: '100%', background });

    return Swap({ ...rest, hug, onPress, caption: children,
      children: [
        Swap.Look({ state: 'off', children: face(states.background) }),
        Swap.Look({ state: 'on', children: face(states.background) }),
        Swap.Look({ state: 'offHover', children: face(states.backgroundHover) }),
        Swap.Look({ state: 'onHover', children: face(states.backgroundHover) }),
        Swap.Look({ state: 'offLocked', children: face(states.backgroundLocked) }),
        Swap.Look({ state: 'onLocked', children: face(states.backgroundLocked) }),
      ],
    });
  }

  return {
    type: BUTTON_TYPE,
    props: {
      ...withControl({ ...rest, background: states.background }),
      ...rest.transition !== undefined && { __transition: rest.transition },
      backgroundHover: states.backgroundHover,
      backgroundPressed: states.backgroundPressed,
      backgroundLocked: states.backgroundLocked,
      ...onPress === undefined
        ? rest.animationId === undefined ? { onPress: (): void => {} } : {}
        : typeof onPress === 'function' ? { onPress } : { __clientAction: onPress },
      // Private: the build reads it off the element, and no payload has a field for it.
      ...hug === true ? { __hug: true } : {},
      ...hitSlop === undefined || hitSlop === 0 ? {} : { __hitSlop: hitSlop },
      children,
    },
  };
};

/**
 * Whether a built `<Button>` is a container screen's close button: its press
 * is the handle `useExit()` gives a container. It draws like any button but
 * takes no slot — the client closes the screen, and script hears the close.
 */
export function isExitButton(element: JSX.Element): boolean {
  return isContainerExit(element.props.onPress);
}

/** A named press can run entirely on the client when the button has no server handler. */
export function isNamedClientButton({ props }: JSX.Element): boolean {
  return typeof props.__animationId === 'string' && props.onPress === undefined && props.__clientAction === undefined;
}

/**
 * Only presses handled by server script claim a button slot.
 */
export function buttonCell(element: JSX.Element): 'button' | undefined {
  return element.type === BUTTON_TYPE && !isExitButton(element) && !isNamedClientButton(element)
    && element.props.__clientAction === undefined
    ? 'button'
    : undefined;
}
