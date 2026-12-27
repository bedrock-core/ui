import { childElements, optionElements, MODAL_DROPDOWN_SLOT_TYPE } from '@bedrock-core/ui-runtime/compile';
import type { JSX } from '@bedrock-core/ui-runtime';
import { dropdownFace } from '../../faces';
import type { ControlEntry } from '../../jsonui';
import { backgroundOf, dropdownMount, type FieldBase, scaleOf } from '../utils/fields';
import { boxOf, num, str } from '../utils/shared';
import type { NodeDefinition } from '../utils/types';

/**
 * A closed chooser: the current option's label, and the list the engine opens.
 *
 * Only the closed state is a face. The open list is drawn by the engine in a
 * popup of its own, which is why the popup travels beside the face rather than
 * in it — see {@link DropdownNode.popup}.
 */
export interface DropdownNode extends FieldBase {
  kind: 'dropdown';
  /** The closed box's surface and the popup's, as the mounted dropdown reads them. */
  mount: Record<string, string>;
  /** The closed box's texture; absent leaves the face's blank canvas. */
  background?: string;
  /** The label of the option the build started on. */
  text: string;
  /** Closed-value typography and placement, as resolved by the runtime component. */
  currentLabel?: { fontType: string; fontScaleFactor: number; color: readonly [number, number, number]; offset: [number, number] };
  /**
   * The popup, baked for the OVERLAY the host emits at the screen root.
   *
   * It cannot ride this cell: the list has to draw over the whole screen, and
   * mounting it inside the native dropdown's own subtree took the client down
   * — names in there are the engine's to resolve.
   */
  popup: { texture: string; height: number; options: number };
}

declare module '../utils/types' {
  interface IrNodeMap {
    dropdown: DropdownNode;
  }
}

/** The label of the option a chooser starts on; the value itself when no option carries it. */
export const currentOptionLabel = (element: JSX.Element): string => {
  const value = str(element.nativeArgs?.['defaultValue']);
  const options = childElements(element.props.children);
  const current = options.find(option => str(option.props.value) === value) ?? options[0];

  return current === undefined ? value : str(current.props.label, value);
};

/** What each color code draws, 0 to f, as the client's own palette has it. */
const CODE_COLORS = [
  0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xffaa00, 0xaaaaaa,
  0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff,
] as const;

/**
 * A color code as the label's own color.
 *
 * The closed box draws its option through a localized label, and a lang key
 * with a code in front of it no longer resolves.
 */
const codeColor = (code: string): readonly [number, number, number] => {
  if (code === '') { return [1, 1, 1]; }

  const digit = /^§([0-9a-f])$/.exec(code)?.[1];

  if (digit === undefined) {
    throw new Error(`Dropdown currentColor takes one color code from §0 to §f, not "${code}".`);
  }

  const color = CODE_COLORS[parseInt(digit, 16)];

  return [(color >> 16) / 255, ((color >> 8) & 0xff) / 255, (color & 0xff) / 255];
};

export const dropdownDefinition: NodeDefinition<DropdownNode> = {
  kind: 'dropdown',
  types: [MODAL_DROPDOWN_SLOT_TYPE],

  lower(element, _type, ctx): DropdownNode {
    return {
      kind: 'dropdown',
      name: ctx.name('field'),
      rect: ctx.rect,
      ...ctx.decoration,
      address: ctx.cellOf(element).address,
      enabled: element.props.enabled !== false,
      mount: dropdownMount(element.props),
      scale: scaleOf(element.props),
      ...backgroundOf(element.props),
      text: currentOptionLabel(element),
      currentLabel: {
        fontType: str(element.props.currentFontType, 'default'),
        fontScaleFactor: num(element.props.currentFontScale, 2),
        color: codeColor(str(element.props.currentColor)),
        offset: [num(element.props.currentX, 8), num(element.props.currentY, -4)],
      },
      // `popupHeight` is `Dropdown`'s own computation (rows x 17 + the fused
      // border + padding), baked as given.
      popup: { texture: str(element.props.popupBackground), height: num(element.props.popupHeight, 20), options: optionElements(element.props.children).length },
    };
  },

  socket: () => 'field',

  face(node): ControlEntry {
    return dropdownFace({
      ...boxOf(node),
      ...node.background === undefined ? {} : { background: node.background },
      text: node.text,
      style: { fontScaleFactor: node.scale },
    });
  },
};
