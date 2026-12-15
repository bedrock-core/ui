import { FORM_COUNT_PREFIX } from '@bedrock-core/ui-runtime/compile';
import { entryGate } from './entry';
import type { Connector, Control, ControlEntry } from '../types';

/** A list's payload: which entry the count travels on, and what the build rendered. */
export interface Count {
  /** The entry holding how many rows are real. */
  address: number;
  /** How many the build rendered, so the gates are seeded rather than flashing. */
  initial: number;
  /** How many rows were compiled, which is the largest count a gate has to enumerate. */
  max: number;
}

/** Counts travel as strings. Match the inclusive range of codes so an
 * unresolved entry never shows a row or scroll variant. */
export const countGate = (collection: string, data: Count, from: number, to: number): Control => {
  const codes = Array.from({ length: to - from + 1 }, (_, offset) => `${FORM_COUNT_PREFIX}${String(from + offset)}`);

  return entryGate(collection, data.address, data.initial >= from && data.initial <= to, codes);
};

/**
 * A variable count: the rows the face drew, each behind a gate on one entry.
 *
 * The face already drew the stack — every row in a panel one span tall, the
 * surplus hidden — and this makes the stack declare the collection so each row
 * panel, a DIRECT child, can carry the count entry's index and read it back. A
 * stack gives an invisible child no space, measured, static and bound alike,
 * so the rows past the count collapse and the visible ones pack from the top.
 * That is the one place a compiled screen reflows at runtime, and it costs
 * nothing.
 */
export const list: Connector<Count> = (data, face, ctx) => {
  const [key, stack] = Object.entries(face)[0] ?? ['', {}];

  return {
    [key]: {
      ...stack,
      collection_name: ctx.collection,
      controls: (stack.controls ?? []).map((row, index): ControlEntry => {
        const [rowKey, panel] = Object.entries(row)[0] ?? ['', {}];
        const { visible: _visible, ...rest } = panel;

        return {
          [rowKey]: {
            ...rest,
            ...countGate(ctx.collection, data, index + 1, data.max),
          },
        };
      }),
    },
  };
};
