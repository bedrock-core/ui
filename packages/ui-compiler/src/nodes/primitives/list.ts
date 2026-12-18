import { FACTORY_LIST_TYPE, LIST_SLOT_TYPE, factoryList, listCount } from '@bedrock-core/ui-runtime/compile';
import { listFace, type Row } from '../../faces';
import type { ControlEntry } from '../../jsonui';
import { boxOf, num } from '../utils/shared';
import type { IrNode, NodeBase, NodeDefinition } from '../utils/types';

/** A bounded stack has a count entry. A native collection repeats one template. */
export interface ListNode extends NodeBase {
  kind: 'list';
  factory?: { tag: string; gap: number };
  /** The compiled row subtrees, one per slot, rects relative to this node. */
  rows: IrNode[];
  /** The channel the count travels on — a form entry, a modal row. */
  countEntry: number;
  /** The count the build rendered with: how many gates are seeded visible. */
  initial: number;
}

declare module '../utils/types' {
  interface IrNodeMap {
    list: ListNode;
  }
}

export const listDefinition: NodeDefinition<ListNode> = {
  kind: 'list',
  types: [LIST_SLOT_TYPE, FACTORY_LIST_TYPE],

  lower(element, _type, ctx): ListNode {
    const collection = factoryList(element);
    const template = collection?.rows[0];
    const style = element.props.__layout;
    const gap = typeof style === 'object' && style ? num(Reflect.get(style, 'gap'), 0) : 0;

    if (template) {
      for (const field of [template.press, template.label, template.icon, template.indicator]) {
        if (field) { field.props.__collectionField = true; }
      }
    }

    return {
      kind: 'list',
      name: ctx.name('list'),
      rect: ctx.rect,
      ...ctx.decoration,
      ...collection && { factory: { tag: collection.tag, gap } },
      rows: ctx.children(template ? { ...element, props: { ...element.props, children: template.root } } : element, ctx.own),
      countEntry: collection ? -1 : ctx.channelOf(element).address,
      initial: collection ? 1 : num(listCount(element), 0),
    };
  },

  children(node): IrNode[] {
    return node.rows;
  },

  socket: () => 'list',

  // Each row in a panel exactly one pitch tall (gap included, the last row its
  // own height), so the stack keeps the layout's spacing; the rows past the
  // reference count hidden, which is what the host's gates seed from.
  face(node, ctx): ControlEntry {
    const rows: Row[] = node.rows.map((row, index): Row => {
      const next = node.rows[index + 1];

      return {
        name: row.name,
        control: ctx.emitNode({ ...row, rect: { ...row.rect, y: 0 },
          ...row.native?.offset ? { native: { ...row.native, offset: [row.native.offset[0], 0] } } : {} }),
        span: next === undefined ? row.rect.height + (node.factory?.gap ?? 0) : next.rect.y - row.rect.y,
      };
    });

    return listFace({ ...boxOf(node), rows, shown: node.initial });
  },
};
