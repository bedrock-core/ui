import type { JSX, ButtonProps as PrimitiveButtonProps } from '@bedrock-core/ui-runtime';
import { Button as PrimitiveButton, Text } from '@bedrock-core/ui-runtime';
import { Link } from '@bedrock-core/navigation';
import type { ScreenDestination } from '@bedrock-core/navigation';
import { theme } from './tokens';

export type ButtonVariant = 'hero' | 'primary' | 'secondary' | 'contrast' | 'danger' | 'realm' | 'transparent';

export interface ButtonProps extends PrimitiveButtonProps {
  variant?: ButtonVariant;
  /**
   * The screen this button opens, `<addon>:<name>`. A button with one is a
   * `<Link>`: where it leads is data the build reads, so a screen of them can be
   * shown by an addon that has none of this one's script.
   */
  to?: ScreenDestination;
  /** With `to`: take the place of the screen this button is on rather than stacking over it. */
  replace?: boolean;
  /** The way back, in place of `to`: the player's own stack decides where. */
  back?: boolean;
}

export function Button({
  variant = 'primary',
  enabled = true,
  onPress,
  to,
  replace,
  back,
  children,
  ...rest
}: ButtonProps): JSX.Element {
  const t = theme.components.button.variants[variant].textures;
  const ts = theme.components.button.variants[variant].textStyle;

  const resolvedChildren = typeof children === 'string'
    ? Text({ font: ts.font, scale: ts.scale, children: `${enabled ? ts.color : ts.disabledColor}${children}` })
    : children;

  const styled = {
    background: t.default,
    backgroundHover: t.hover,
    backgroundPressed: t.pressed,
    backgroundLocked: t.disabled,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingLeft: theme.components.button.padding.x,
    paddingRight: theme.components.button.padding.x,
    paddingTop: theme.components.button.padding.y,
    paddingBottom: variant === 'hero' ? 10 : theme.components.button.padding.y,
    ...rest,
    enabled,
    children: resolvedChildren,
  };

  if (to !== undefined) {
    return Link({ ...styled, to, ...replace === true ? { replace: true } : {} });
  }

  return back === true ? Link({ ...styled, back: true }) : PrimitiveButton({ ...styled, onPress });
}
