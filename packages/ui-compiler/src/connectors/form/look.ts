import { FORM_LOOK_PREFIX } from '@bedrock-core/ui-runtime/compile';
import { FULL, topLeft } from '../../faces';
import { entryGate, placed } from './entry';
import type { Connector, Control, ControlEntry } from '../types';

/** One version of a carried look: what it is called, the entry naming the look worn, and which look this is. */
export interface LookVersion {
  name: string;
  address: number;
  index: number;
}

export const lookGate = (collection: string, address: number, index: number): Control =>
  entryGate(collection, address, index === 0, [`${FORM_LOOK_PREFIX}${String(index)}`]);

/** The host keeps the placement and the entry selects which face to draw. */
export const look: Connector<LookVersion> = (data, face, ctx) => {
  const [key, control] = Object.entries(face)[0] ?? ['', {}];
  const { size: _size, ...placement } = placed({ [key]: { ...control, visible: undefined } });
  const { layer: _layer, visible: _visible, ...inner } = control;

  return {
    [`${data.name}_look`]: {
      type: 'stack_panel',
      orientation: 'vertical',
      ...placement,
      size: control.size ?? FULL,
      collection_name: ctx.collection,
      controls: [{
        gate: {
          type: 'panel',
          size: control.size ?? FULL,
          ...topLeft,
          ...lookGate(ctx.collection, data.address, data.index),
          controls: [{ [key]: { ...inner, offset: [0, 0] } }],
        },
      }],
    } satisfies ControlEntry[string],
  };
};
