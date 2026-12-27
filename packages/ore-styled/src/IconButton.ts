import type { JSX } from '@bedrock-core/ui-runtime';
import { Button, type ButtonProps } from './Button';
import { theme } from './tokens';

export type ButtonIcon = 'back' | 'close' | 'minimize' | 'maximize' | {
  /** Resource pack texture path without the file extension. */
  default: string;
  /** Falls back to the default icon. */
  hover?: string;
  /** Falls back to the hover icon. */
  pressed?: string;
  /** Falls back to the default icon. */
  disabled?: string;
};

export interface IconButtonProps extends Omit<ButtonProps,
  'variant' | 'children' | 'width' | 'height' | 'size' | 'background' | 'backgroundHover' | 'backgroundPressed' | 'backgroundLocked'> {
  /** Header icon or custom textures for the button states. */
  icon: ButtonIcon;
  /** Square side in texels. Defaults to the header icon size. */
  size?: number;
}

/** A square button whose entire face is the icon, including on navigation links. */
export function IconButton({ icon, size = theme.components.header.iconSize, ...props }: IconButtonProps): JSX.Element {
  const { textures } = theme.components.header;
  const faces = typeof icon === 'string'
    ? {
        default: textures[icon],
        hover: textures[`${icon}Hover`],
        pressed: icon === 'back' || icon === 'close' ? textures[`${icon}Pressed`] : undefined,
      }
    : icon;
  const hover = faces.hover ?? faces.default;

  return Button({
    ...props,
    width: size,
    height: size,
    paddingLeft: 0,
    paddingRight: 0,
    paddingTop: 0,
    paddingBottom: 0,
    background: faces.default,
    backgroundHover: hover,
    backgroundPressed: faces.pressed ?? hover,
    backgroundLocked: faces.disabled ?? faces.default,
  });
}
