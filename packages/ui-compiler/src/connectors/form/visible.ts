import { FORM_FLAG_ON } from '@bedrock-core/ui-runtime/compile';
import { FULL, HUG, topLeft } from '../../faces';
import type { Measure } from '../../jsonui';
import { entryGate, entrySource, placed } from './entry';
import type { Connector, Control, ControlEntry, Emit } from '../types';

export interface Gate {
  name: string;
  address: number;
  isolate?: boolean;
  /** An overlay already owns its space and must not measure percentage children. */
  fixedSize?: Control['size'];
}

/** Keep native modal fields and radio groups outside the visibility entry. */
function isolatedVisibility(initial: boolean, data: Gate, ctx: Emit): Control {
  const source = entrySource(`visible_${data.name}`, data.address, entryGate(ctx.collection, data.address, initial, [FORM_FLAG_ON]), ctx);

  return {
    visible: '#visible',
    property_bag: { '#visible': initial },
    bindings: [{
      binding_type: 'view',
      source_control_name: source,
      source_property_name: '#visible',
      target_property_name: '#visible',
    }],
  };
}

/** A gate can hug fixed content so hidden rows collapse. Parent-relative
 * dimensions belong on the outer stack, with the gate and face filling it. */
function gateSizes(size: NonNullable<Control['size']>, fixed?: Control['size']): { wrapper: Control['size']; content: Control['size'] } {
  if (fixed !== undefined || !Array.isArray(size)) { return { wrapper: fixed ?? HUG, content: size }; }

  const wrapper: [Measure, Measure] = [...HUG];
  const content: [Measure, Measure] = [...size];

  for (const axis of [0, 1] as const) {
    const value = size[axis];

    if (typeof value === 'string' && /%(?:\s|$)/.test(value)) {
      wrapper[axis] = value;
      content[axis] = '100%';
    }
  }

  return { wrapper, content };
}

export const visible: Connector<Gate> = (data, face, ctx) => {
  const [key, control] = Object.entries(face)[0] ?? ['', {}];
  const { size: _size, ...placement } = placed({ [key]: { ...control, visible: undefined } });
  const initial = control.visible !== false;
  const direct = !data.isolate;
  const visibility = direct
    ? entryGate(ctx.collection, data.address, initial, [FORM_FLAG_ON])
    : isolatedVisibility(initial, data, ctx);
  const { layer: _layer, visible: _visible, ...inner } = control;
  const { wrapper, content } = gateSizes(control.size ?? FULL, data.fixedSize);

  return {
    [`${data.name}_vis`]: {
      type: 'stack_panel',
      orientation: 'vertical',
      ...placement,
      size: wrapper,
      ...direct ? { collection_name: ctx.collection } : {},
      controls: [{
        gate: {
          type: 'panel',
          size: content,
          ...topLeft,
          ...visibility,
          controls: [{ [key]: { ...inner, size: content, offset: [0, 0] } }],
        },
      }],
    } satisfies ControlEntry[string],
  };
};
