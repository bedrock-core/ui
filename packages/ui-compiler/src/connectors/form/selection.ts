import type { Binding, Connector, Control } from '../types';
import { entrySource, payloadBindingFor } from './entry';

interface Selection {
  address: number;
  initial: string;
  indexes: readonly number[];
}

/** Resolve each server membership in the collection itself. Only the native
 * selection can change while the form is open. Keep the radios and the page
 * outside the collection so they retain their own input context. */
export const selection: Connector<Selection> = ({ address, initial, indexes }, entry, ctx) => {
  const [name, control] = Object.entries(entry)[0];
  const payload = payloadBindingFor(ctx.collection);
  const fields: NonNullable<Control['property_bag']> = {};
  const bindings: Binding[] = [];
  const terms: string[] = [];
  let selected = false;

  for (const index of indexes) {
    const member = `#member_${index}`;
    const radio = `#navigation_selected_${index}`;
    const token = `|${index}|`;

    fields[member] = initial.includes(token);
    fields[radio] = control.property_bag?.[radio] === true;
    selected ||= fields[member] === true && fields[radio] === true;
    bindings.push({
      binding_type: 'collection', binding_collection_name: ctx.collection,
      binding_name: `(not ((${payload} - '${token}') = ${payload}))`, binding_name_override: member,
      binding_condition: 'always',
    });
    terms.push(`(${member} and ${radio})`);
  }

  bindings.push(...control.bindings?.filter(binding => binding.target_property_name !== '#visible') ?? []);

  // Keep the expression bounded for navigators with long histories.
  const groups: string[] = [];

  for (let start = 0; start < terms.length; start += 16) {
    const group = `#selection_group_${start}`;
    const expression = `(${terms.slice(start, start + 16).join(' or ')})`;

    if (terms.length <= 16) {
      groups.push(expression);
    } else {
      fields[group] = false;
      bindings.push({ binding_type: 'view', source_property_name: expression, target_property_name: group });
      groups.push(group);
    }
  }

  const source = entrySource(`selection_${name}`, address, { property_bag: fields, bindings }, ctx);

  return { [name]: {
    ...control,
    visible: selected,
    property_bag: { '#visible': selected },
    bindings: [{
      binding_type: 'view', source_control_name: source,
      source_property_name: groups.length === 1 ? groups[0] : `(${groups.join(' or ')})`,
      target_property_name: '#visible',
    }],
  } };
};
