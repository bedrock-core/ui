import { ControlProps, UNSTYLED_TEXTURE, withControl } from './control';
import { FunctionComponent, JSX } from '../jsx';
import type { AnimationColor, AnimationFrame, AnimationTrack, AnimationVector, AsepriteAnimation } from './animation';
import type { ClientChoice, ClientColor, ClientValueState } from '../hooks/useClientState';

/** The host `type` emitted by {@link Image}. */
export const IMAGE_TYPE = 'image';

export interface ImageProps extends ControlProps {

  /**
   * Path to the texture image from resource pack root
   * e.g., "textures/ui/my_image"
   * Defaults to the unstyled placeholder texture.
   */
  texture?: string;
  /**
   * Force a runtime texture entry when the compiler cannot see the dependency.
   */
  live?: boolean;
  /** Tint applied to the image's texture on a compiled screen. */
  color?: ClientColor | AnimationTrack<AnimationColor>;
  /** The texture window origin in source pixels. */
  uv?: AnimationVector | AnimationTrack<AnimationVector>;
  /** Dimensions of the texture window in source pixels. */
  uvSize?: AnimationVector;
  /** Sprite-sheet playback from Animation.flipbook() or Animation.aseprite(). */
  frame?: AnimationTrack<AnimationFrame> | AsepriteAnimation;
  /** Fraction of the texture clipped, from 0 (full image) to 1 (hidden). */
  clipRatio?: number | AnimationTrack<number>;
  /** Edge to clip toward. Defaults to left when clipRatio is set. */
  clipDirection?: 'left' | 'right' | 'up' | 'down';
}

/** Whether a built `<Image>` carries its texture live — how a compiling host tells it from a baked one. */
export function liveTexture(element: JSX.Element): boolean {
  return element.type === IMAGE_TYPE && (element.props.__live === true || element.props.__textureChannel === true);
}

export const Image: FunctionComponent<ImageProps> = ({ texture, live, color: tint, uv, uvSize, frame, clipRatio, clipDirection, ...rest }:
  Omit<ImageProps, 'color' | 'texture'> & {
    color?: ImageProps['color'] | ClientValueState<ClientColor> | ClientChoice<ClientColor>;
    texture?: string | ClientValueState<string> | ClientChoice<string>;
  }): JSX.Element => {
  const clientTexture = typeof texture === 'object' && texture !== null ? texture : undefined;
  const path = clientTexture
    ? 'state' in clientTexture ? (clientTexture.state.initial ? clientTexture.on : clientTexture.off) : clientTexture.initial
    : texture;
  const hasClientColor = tint !== undefined && ('option' in tint || 'state' in tint);
  const color = hasClientColor ? undefined : tint;

  return {
    type: IMAGE_TYPE,
    props: {
      ...withControl({ ...rest, ...(color ?? uv ?? uvSize ?? frame ?? clipRatio ?? clipDirection) === undefined
        ? {}
        : { __animationProps: { color, uv, uvSize, frame, clipRatio, clipDirection } } }),
      ...clientTexture ? { __clientTexture: clientTexture } : live === true ? { __live: true } : {},
      ...hasClientColor ? { __clientColor: tint } : {},
      // Keep the full path in the final field for both baked and bound textures.
      value: { tail: path ?? UNSTYLED_TEXTURE },
    },
  };
};
