import { JSX } from '../jsx/jsx-runtime';
import type { LayoutProps } from './layout';
import type { TestProps } from '../testing';
import type { AnimationTrack, AnimationVector } from './animation';

/**
 * Blank-canvas placeholder texture (3×3 nineslice, 1px borders) — the default look
 * of every primitive surface the user hasn't styled.
 */
export const UNSTYLED_TEXTURE = 'textures/ui/unstyled';

export interface ControlProps extends LayoutProps, TestProps {
  /** Names a native input for a clip driven by that input. */
  animationId?: string;
  /** Opacity in 0..1 on a compiled screen. */
  alpha?: number | AnimationTrack<number>;
  /** Visual displacement in UI pixels on a compiled screen. */
  offset?: AnimationVector | AnimationTrack<AnimationVector>;
  /** Visual dimensions in UI pixels. Width and height still reserve the layout box. */
  size?: AnimationVector | AnimationTrack<AnimationVector>;
  visible?: boolean;
  /**
   * Carry `visible` on a compiled screen whether or not the build's liveness
   * probe sees it flip — the probe perturbs each state slot a few ways, and a
   * visibility that is false in every one of them is otherwise baked hidden.
   * The conditional sugar sets this on every `{cond && <X/>}` it rewrites: a
   * condition an author wrote is dynamic by intent.
   */
  liveVisible?: boolean;
  enabled?: boolean;
  /** Texture painted over content plus padding. Margins remain outside; slice borders add no layout space. */
  background?: string;
}

// StateBackgroundProps + resolveStateBackgrounds moved to ./stateBackground; re-exported
// here so existing `from '../control'` imports keep working.
export { resolveStateBackgrounds, type StateBackgroundProps } from './stateBackground';

/**
 * The props every control carries, whatever it draws.
 *
 * Two jobs. The layout phase reads `__layout` and writes the computed geometry
 * back into `jsonUIx/y/Width/Height`, which is what the compiler emits as the
 * control's offset and size. And the values a control has regardless of type —
 * shown, enabled, its background, the scroll it sits in, its font — are given
 * defaults here so every pass can read them without asking whether the author
 * set them.
 *
 * `region` is filled in by the region-propagation pass with the nearest scroll
 * ancestor's index; `fontType` is a valid engine alias on every control, not
 * just text, because the label the pack mounts reads that slot for any cell.
 *
 * The geometry defaults are placeholders: use the flex props (`flexGrow`,
 * `width`, …) rather than setting `jsonUI*` by hand.
 *
 * @param props Component properties extending ControlProps
 * @returns The control's props, defaults filled in
 */
export function withControl(props: JSX.Props): JSX.Props {
  const {
    animationId,
    alpha,
    offset,
    size,
    __animationProps,
    visible,
    testId,
    testRole,
    testName,
    __testRole,
    __testName,
    liveVisible,
    enabled,
    background,
    __widthSlot,
    __trans,
    // Layout props
    width,
    height,
    display,
    flexDirection,
    justifyContent,
    alignItems,
    alignContent,
    wrap,
    gap,
    rowGap,
    columnGap,
    padding,
    paddingTop,
    paddingRight,
    paddingBottom,
    paddingLeft,
    flexGrow,
    flexShrink,
    flexBasis,
    flex,
    alignSelf,
    margin,
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    minWidth,
    minHeight,
    maxWidth,
    maxHeight,
    aspectRatio,
    // Positioning
    position,
    top,
    right,
    bottom,
    left,
    zIndex,
  } = props;

  return {
    ...testId === undefined ? {} : { testId },
    ...testRole === undefined ? {} : { testRole },
    ...testName === undefined ? {} : { testName },
    ...__testRole === undefined ? {} : { __testRole },
    ...__testName === undefined ? {} : { __testName },
    visible: visible ?? true,
    ...liveVisible === true ? { liveVisible: true } : {},
    // Internal to the build's composing components: the slot the layout records this box's width
    // under, and a translated text's layout as the build recorded it.
    ...typeof __widthSlot === 'number' ? { __widthSlot } : {},
    ...__trans === undefined ? {} : { __trans },
    enabled: enabled ?? true,

    background: background ?? '',
    // The scroll this control sits in. 0 until the region-propagation pass
    // overwrites it with the nearest scroll ancestor's index.
    region: 0,
    ...(typeof animationId === 'string' ? { __animationId: animationId } : {}),
    ...alpha === undefined && offset === undefined && size === undefined && __animationProps === undefined
      ? {}
      : {
          __animationProps: {
            ...alpha === undefined ? {} : { alpha },
            ...offset === undefined ? {} : { offset },
            ...size === undefined ? {} : { size },
            ...typeof __animationProps === 'object' ? __animationProps : {},
          },
        },
    // A valid engine alias on every control, not only text; `Text` overwrites it.
    fontType: 'default',

    // Read by the layout phase, which writes its result back above.
    __layout: {
      display,
      width,
      height,
      flexDirection,
      justifyContent,
      alignItems,
      alignContent,
      wrap,
      gap,
      rowGap,
      columnGap,
      padding,
      paddingTop,
      paddingRight,
      paddingBottom,
      paddingLeft,
      flex,
      flexGrow,
      flexShrink,
      flexBasis,
      alignSelf,
      margin,
      marginTop,
      marginRight,
      marginBottom,
      marginLeft,
      minWidth,
      minHeight,
      maxWidth,
      maxHeight,
      aspectRatio,
      position,
      top,
      right,
      bottom,
      left,
      zIndex,
    },
  };
}

/**
 * Whether an element is a CONTROL — something with a box — rather than
 * structure the passes walk through.
 *
 * Asked before the layout phase has run, so it cannot look at the geometry:
 * `__layout` is what {@link withControl} puts there and what the layout phase
 * reads, and having it is what makes an element a control.
 */
export function isControlled(props: JSX.Props): boolean {
  return typeof props['__layout'] === 'object' && props['__layout'] !== null;
}
