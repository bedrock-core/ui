import type { ClientStateValue, JSX } from '@bedrock-core/ui-runtime';
import type { ClientChoice, ClientState, ClientValueState } from '@bedrock-core/ui-runtime/compile';
import { childElements } from '@bedrock-core/ui-runtime/compile';
import type { Binding, Control, ControlEntry } from './jsonui';
import { swapControlName, type SwapNode } from './nodes/primitives/swap';
import { childrenOf } from './nodes';
import type { IrNode } from './nodes/utils/types';

type Handle = ClientValueState<ClientStateValue> | ClientState;
export interface ClientSource { name: string; property: string }
export type ClientReaders = { text?: ClientSource; color?: ClientSource; texture?: ClientSource };
export interface PreparedValues {
  controls: ControlEntry[];
  conditions: Map<ClientState, ClientSource>;
  layouts: Map<JSX.Element, IrNode[]>;
  routeValues: Map<JSX.Element, { source: string; names: string[] }>;
}
interface Group {
  name: string;
  values: ClientStateValue[];
  writes: { node: SwapNode; operation: 'set' | 'toggle'; value: number }[];
  tests: Map<number, boolean>;
  projections: { index: number; on: unknown; off: unknown; property: string }[];
  text: boolean;
  color: boolean;
  texture: boolean;
  route?: { indexes: number[] } & ({ root: JSX.Element; initial: number } | { bodies: string[] });
}

const view = (source_property_name: string, target_property_name: string, source_control_name?: string): Binding => ({
  binding_type: 'view', ...(source_control_name && { source_control_name }), source_property_name, target_property_name, binding_condition: 'always',
});

function optionIndex(group: Group, value: ClientStateValue): number {
  const index = group.values.findIndex(item => item === value || (Array.isArray(item) && Array.isArray(value)
    && item.length === value.length && item.every((channel, i) => channel === value[i])));

  if (index >= 0) { return index; }

  return group.values.push(value) - 1;
}

/** Native radio indexes select authored values from a property bag on this screen. */
export function prepareClientValues(namespace: string, nodes: ReadonlyMap<JSX.Element, IrNode>, root: IrNode): PreparedValues {
  const groups = new Map<Handle, Group>();
  const controls: ControlEntry[] = [];
  const conditions = new Map<ClientState, ClientSource>();
  const layouts = new Map<JSX.Element, IrNode[]>();
  const routeValues: PreparedValues['routeValues'] = new Map();
  const dimensions = new Set<ClientValueState<number | string>>();

  if (!Array.from(nodes.keys()).some(({ props }) => props.__clientState || props.__clientText || props.__clientColor || props.__clientTexture
    || props.__clientRoute || props.__clientVisible || props.__clientWidth || props.__clientHeight)) {
    return { controls, conditions, layouts, routeValues };
  }

  // Sibling resolution can move or copy nodes after lowering. Configure the mounted instance.
  const mounted = new Map<string, IrNode>();
  const variants = new Map<NonNullable<IrNode['clientLayout']>, IrNode[]>();

  function collect(node: IrNode): void {
    mounted.set(node.name, node);

    if (node.clientLayout) {
      const members = variants.get(node.clientLayout) ?? [];

      members.push(node);
      variants.set(node.clientLayout, members);
    }

    childrenOf(node).forEach(collect);
  }

  collect(root);

  const groupOf = (state: Handle): Group => {
    let group = groups.get(state);

    if (!group) {
      group = { name: 'client_value_' + groups.size, values: 'select' in state ? [false, true] : [state.initial],
        writes: [], tests: new Map(), projections: [], text: false, color: false, texture: false };
      groups.set(state, group);
    }

    return group;
  };

  const source = (group: Group, property: string): ClientSource => ({ name: namespace + '_' + group.name, property });

  const condition = (state: ClientState, asText = false): void => {
    const group = groupOf(state.source?.state ?? state);
    const index = state.source ? optionIndex(group, state.source.value) : 1;

    group.tests.set(index, asText || group.tests.get(index) === true);
    conditions.set(state, source(group, '#is_' + index));
  };

  const project = (choice: ClientChoice<unknown>, text: boolean): ClientSource => {
    const state = choice.state;
    const group = groupOf(state.source?.state ?? state);
    const index = state.source ? optionIndex(group, state.source.value) : 1;
    const property = '#projection_' + group.projections.length;

    group.tests.set(index, group.tests.get(index) ?? false);
    group.projections.push({ index, property, on: text ? '§r' + String(choice.on) : choice.on, off: text ? '§r' + String(choice.off) : choice.off });

    return source(group, property);
  };

  for (const [element, lowered] of nodes) {
    const copies = lowered.clientLayout && variants.get(lowered.clientLayout);

    if (copies) { layouts.set(element, copies); }

    const node = mounted.get(lowered.name);

    if (!node) { continue; }

    const p = element.props;
    const state = p.__clientState;

    if (p.__clientRoute) {
      const { state: slot, values } = p.__clientRoute;
      const group = groupOf(slot);

      if (group.route) { throw new Error('A client state slot cannot follow two navigators.'); }

      const indexes = values.map(value => optionIndex(group, value));

      group.route = p.__readingKind === 'root'
        ? { indexes, root: element, initial: Number(p.__readingInitial) }
        : { indexes, bodies: childElements(p.children).filter(child => child.props.__clientRoutePage !== undefined)
            .map(child => nodes.get(child)!.name) };
    }

    if (node.kind === 'swap' && state) {
      const { write } = state;
      const group = groupOf(write?.slot ?? state);

      group.writes.push({ node, operation: write ? 'set' : 'toggle', value: write ? optionIndex(group, write.value) : 1 });
    }

    for (const choice of [p.__clientVisible, p.__clientWidth, p.__clientHeight]) {
      if (choice && 'option' in choice) { dimensions.add(choice); } else if (choice) { condition(choice.state); }
    }

    const fields: ClientReaders = {};

    if (p.__clientText) {
      const state = p.__clientText;

      if ('state' in state) {
        fields.text = project(state, true);
      } else if ('select' in state && state.source) {
        condition(state, true);
        const selected = conditions.get(state)!;

        fields.text = { name: selected.name, property: '#text' + selected.property.slice(1) };
      } else {
        const group = groupOf(state);

        group.text = true;
        fields.text = source(group, '#text');
      }
    }

    if (p.__clientColor) {
      if ('state' in p.__clientColor) { fields.color = project(p.__clientColor, false); } else {
        const group = groupOf(p.__clientColor);

        group.color = true;
        fields.color = source(group, '#color');
      }
    }

    if (p.__clientTexture) {
      if ('state' in p.__clientTexture) { fields.texture = project(p.__clientTexture, false); } else {
        const group = groupOf(p.__clientTexture);

        group.texture = true;
        fields.texture = source(group, '#path');
      }
    }

    if ((fields.text || fields.color || fields.texture) && (node.kind === 'text' || node.kind === 'image')) { node.clientValues = fields; }
  }

  for (const dimension of dimensions) {
    const group = groupOf(dimension);

    for (const value of group.values) {
      if (typeof value === 'string' || typeof value === 'number') { condition(dimension.option(value)); }
    }
  }

  for (const [state, group] of groups) {
    const bag: Record<string, unknown> = {};
    const bindings: Binding[] = [];

    const initialIndex = 'select' in state && state.initial ? 1 : 0;
    const singleToggle = group.writes.length === 1 && group.writes[0].operation === 'toggle';

    bag['#id'] = initialIndex;

    if (group.route) {
      if (group.writes.length) { throw new Error('A client state slot following a navigator cannot also be written by a press.'); }

      const { indexes } = group.route;

      if ('root' in group.route) {
        // A lazy frame knows its value at compile time. Equal projections share a
        // single immutable source, even when many routes lead to the same layout.
        const name = source(group, '').name;
        const distinct = new Set(indexes);
        const selected = indexes[group.route.initial];
        const owner = (i: number): string => i === selected ? name : name + '_route_' + i;

        for (const i of distinct) {
          const properties: Record<string, unknown> = { '#id': i };

          if (group.text) { properties['#text'] = '§r' + String(group.values[i]); }

          if (group.color) { properties['#color'] = group.values[i]; }

          if (group.texture) { properties['#path'] = group.values[i]; }

          for (const [test, asText] of group.tests) {
            properties['#is_' + test] = i === test;

            if (asText) { properties['#textis_' + test] = '§r' + String(i === test); }
          }

          for (const choice of group.projections) {
            properties[choice.property] = i === choice.index ? choice.on : choice.off;
          }

          controls.push({ [owner(i)]: { type: 'panel', size: [0, 0], property_bag: properties } });
        }

        if (distinct.size > 1) { routeValues.set(group.route.root, { source: name, names: indexes.map(owner) }); }

        continue;
      } else {
        const { bodies } = group.route;

        if (bodies.length !== indexes.length) { throw new Error('Missing client route body.'); }

        const terms = bodies.map((body, i) => {
          const field = '#active_' + i;

          bag[field] = false;
          bindings.push(view('#visible', field, body));

          return '(' + field + ' * ' + indexes[i] + ')';
        });

        bindings.push(view(terms.reduce((sum, term) => '(' + sum + ' + ' + term + ')', '0'), '#id'));
      }
    } else if (singleToggle) {
      const name = swapControlName(namespace, group.writes[0].node.id);

      if ('select' in state) { conditions.set(state, { name, property: '#toggle_state' }); }

      if (!group.text && !group.color && !group.texture && !group.projections.length && [...group.tests].every(([i, text]) => i === 1 && !text)) { continue; }

      bindings.push(view('(1 * #toggle_state)', '#id', name));
    } else if (group.writes.every(write => write.operation === 'set')) {
      // Button indices are unique even when several buttons assign the same value.
      const defaultIndex = group.writes.findIndex(write => write.value === initialIndex);
      let sum = '#base';

      bag[sum] = initialIndex;

      for (const [index, { node, value }] of group.writes.entries()) {
        node.group = group.name;
        node.index = index;
        node.exclusive = true;
        node.on = index === defaultIndex;
        node.defaultIndex = defaultIndex;

        if (value === initialIndex) { continue; }

        const input = '#input_' + index;
        const next = '#sum_' + index;

        bag[input] = false;
        bag[next] = initialIndex;
        bindings.push(view('#toggle_state', input, swapControlName(namespace, node.id)),
          view(`(${sum} ${value < initialIndex ? '-' : '+'} (${Math.abs(value - initialIndex)} * ${input}))`, next));
        sum = next;
      }

      bindings.push(view(sum, '#id'));
    } else {
      if (group.writes.some(write => write.operation !== 'toggle')) {
        throw new Error('Use either toggle buttons or direct assignments for the same client boolean.');
      }

      // Each native toggle contributes one flip, independent of press order.
      let previous = '#initial';

      bag[previous] = state.initial;

      for (const [i, { node }] of group.writes.entries()) {
        node.on = false;
        const input = '#input_' + i;
        const next = '#toggle_' + i;

        bag[input] = false;
        bag[next] = state.initial;
        bindings.push(view('#toggle_state', input, swapControlName(namespace, node.id)),
          view(`(not (${previous} = ${input}))`, next));
        previous = next;
      }

      bindings.push(view(`(1 * ${previous})`, '#id'));
    }

    for (const [field, needed] of [['#text', group.text], ['#color', group.color], ['#path', group.texture]] as const) {
      if (!needed) { continue; }

      for (const [i, value] of group.values.entries()) {
        bag[field + '_' + i] = field === '#text' ? '§r' + String(value) : value;
      }

      bag[field] = bag[field + '_' + initialIndex];
      bindings.push(view(`('${field}_' + #id)`, field));
    }

    for (const [i, asText] of group.tests) {
      bag['#is_' + i] = i === initialIndex;
      bindings.push(view(`(#id = ${i})`, '#is_' + i));

      if (!asText) { continue; }

      bag['#bool_0'] = '§rfalse';
      bag['#bool_1'] = '§rtrue';
      bag['#bit_' + i] = Number(i === initialIndex);
      bindings.push(view(`(1 * #is_${i})`, '#bit_' + i), view(`('#bool_' + #bit_${i})`, '#textis_' + i));
    }

    for (const { index, property, on, off } of group.projections) {
      bag[property + '_0'] = off;
      bag[property + '_1'] = on;
      bag[property + '_bit'] = Number(index === initialIndex);
      bag[property] = index === initialIndex ? on : off;
      bindings.push(view(`(1 * #is_${index})`, property + '_bit'), view(`('${property}_' + ${property}_bit)`, property));
    }

    controls.push({ [source(group, '').name]: { type: 'panel', size: [0, 0], property_bag: bag, bindings } });
  }

  return { controls, conditions, layouts, routeValues };
}

/** Bind the painted leaf, including a label inside a glyph-sized panel. */
export function bindClientValue(control: Control, fields: ClientReaders): void {
  if (control.type !== 'label' && control.type !== 'image') {
    for (const entry of control.controls ?? []) { Object.values(entry).forEach(child => bindClientValue(child, fields)); }

    return;
  }

  if (fields.text && control.type === 'label') {
    control.text = '#text';
    control.localize = false;
    (control.bindings ??= []).push(view(fields.text.property, '#text', fields.text.name));
  }

  if (fields.texture && control.type === 'image') {
    control.texture = '#texture';
    (control.bindings ??= []).push(view(fields.texture.property, '#texture', fields.texture.name));
  }

  if (fields.color) {
    control.color = '#color';
    (control.bindings ??= []).push(view(fields.color.property, '#color', fields.color.name));
  }
}
