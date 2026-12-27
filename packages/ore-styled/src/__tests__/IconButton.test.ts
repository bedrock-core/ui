import { describe, expect, it } from 'vitest';
import { IconButton } from '../IconButton';
import { theme } from '../tokens';

describe('IconButton', () => {
  const { iconSize, textures } = theme.components.header;

  it.each(['back', 'close', 'maximize', 'minimize'] as const)('uses the %s faces', (icon) => {
    const { props } = IconButton({ icon });

    expect(props.background).toBe(textures[icon]);
    expect(props.backgroundHover).toBe(textures[`${icon}Hover`]);
    expect(props.backgroundPressed).toBe(icon === 'back' || icon === 'close' ? textures[`${icon}Pressed`] : textures[`${icon}Hover`]);
    expect(props.backgroundLocked).toBe(textures[icon]);
    expect(props.__layout).toMatchObject({ width: iconSize, height: iconSize });
  });

  it('keeps a custom face square and forwards its press handler', () => {
    const onPress = (): boolean => true;
    const { props } = IconButton({ icon: { default: 'pencil', hover: 'bright', disabled: 'dim' }, size: 20, onPress });

    expect(props).toMatchObject({ background: 'pencil', backgroundHover: 'bright', backgroundPressed: 'bright', backgroundLocked: 'dim', onPress });
    expect(props.__layout).toMatchObject({ width: 20, height: 20 });
  });

  it('uses the icon for unspecified states and keeps an explicit pressed face', () => {
    const { props } = IconButton({ icon: { default: 'arrow', pressed: 'pressed' } });

    expect(props).toMatchObject({ background: 'arrow', backgroundHover: 'arrow', backgroundPressed: 'pressed', backgroundLocked: 'arrow' });
  });
});
