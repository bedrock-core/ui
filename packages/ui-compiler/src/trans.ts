import type { JSX } from '@bedrock-core/ui-runtime';
import { BUTTON_TYPE, childElements, type ComposedRecord, ContainerScreenError, isElement, isTextElementType, SWAP_SLOT_TYPE } from '@bedrock-core/ui-runtime/compile';
import { placed, topLeft } from './faces';
import type { Control, ControlEntry } from './jsonui';
import type { PanelNode } from './ir';
import { boxOf } from './nodes/utils/shared';
import type { FaceEmit } from './nodes/utils/types';

/** Clip each composition to its width range. The tallest remaining outer panel sets the paragraph height. */
export function transFace(node: PanelNode, widths: NonNullable<ComposedRecord['widths']>, ctx: FaceEmit): ControlEntry {
  let first = 0;
  const controls = widths.map(({ width, count }, index): ControlEntry => {
    const lines = node.children.slice(first, first + count);

    first += count;
    const pitch = lines[0]?.rect.height ?? 0;
    const height = count * pitch;
    const next = widths[index + 1];
    const clipped = (size: string | number, children: ControlEntry[]): Control => ({
      type: 'panel', ...topLeft, size: ['100%', size], min_size: [0, 0], max_size: ['100%', height],
      clips_children: true, controls: children,
    });
    const rows = lines.map((line, at) => ctx.emitNode({ ...line,
      rect: { ...line.rect, y: at * pitch }, native: { ...line.native, size: ['100%', pitch], offset: [0, at * pitch] },
    }));
    // Both edges switch within a sixteenth of a UI pixel. %x reads the column's actual width.
    const slope = 16 * height;
    const above = `${100 * slope}%x - ${width * slope - height}px`;
    const below = next ? `-${100 * slope}%x + ${next.width * slope}px` : height;

    return { [`wrap_${index}`]: clipped(below, index === 0 ? rows : [{ lines: clipped(above, rows) }]) };
  });

  return { [node.name]: { type: 'panel', ...placed(boxOf(node)), size: [node.native?.size?.[0] ?? node.rect.width, '100%cm'], controls } };
}

/**
 * What the compiler reads off a `<Trans>` once it is built.
 *
 * A translated text is laid out by its build into lines of pieces, each a label
 * or a press hugging one. That layout is recorded on the text's box, so a screen
 * rendered at runtime can draw the same pieces, and every piece has to be one of
 * the two things a line can hold.
 */

/** Every `<Trans>` under `node`, in document order. */
const eachTrans = (node: unknown, visit: (element: JSX.Element, record: ComposedRecord) => void): void => {
  if (Array.isArray(node)) {
    node.forEach(child => eachTrans(child, visit));

    return;
  }

  if (!isElement(node)) {
    return;
  }

  const record = node.props.__trans;

  if (typeof record === 'object' && record !== null) {
    visit(node, record);

    return;
  }

  eachTrans(node.props.children, visit);
};

/** Every `<Trans>` of a built tree as its build laid it out, for a screen rendered at runtime to draw the same. */
export const transRecords = (tree: JSX.Element): ComposedRecord[] => {
  const records: ComposedRecord[] = [];

  eachTrans(tree, (_element, record) => {
    records.push(record);
  });

  return records;
};

/**
 * Refuses a `<Trans>` component that a line cannot hold: every piece is a label,
 * styled by a `<Text>`, or a press hugging one.
 *
 * @param tree - The built tree.
 * @param screen - The screen's name, for the message.
 */
export const checkTrans = (tree: JSX.Element, screen: string): void => {
  eachTrans(tree, (element) => {
    for (const line of childElements(element.props.children)) {
      for (const piece of childElements(line.props.children)) {
        const pressed = (piece.type === BUTTON_TYPE || piece.type === SWAP_SLOT_TYPE) && piece.props.__hug === true;

        if (!isTextElementType(piece.type) && !pressed) {
          throw new ContainerScreenError(
            `"${screen}" draws a <Trans> whose component became a ${String(piece.type)}.\n`
            + '  A component wrapping text in <Trans> is a <Text>, which styles it, or a press — a\n'
            + '  <Link>, a <Button>, or a button of your own — which hugs it.',
          );
        }
      }
    }
  });
};
