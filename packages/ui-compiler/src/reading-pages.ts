import type { JSX } from '@bedrock-core/ui-runtime';
import type { PreparedValues } from './client-values';
import { readingLayout } from './reading-layout';
import { ControlIndex } from './control-index';
import type { Binding, Control, ControlEntry, Document } from './jsonui';
import { swapControlName } from './nodes/primitives/swap';
import type { IrNode } from './nodes/utils/types';

type Input = { name: string; index: number; action: string; target?: number };
type Page = { name: string; inputs: Input[] };

const view = (source: string, property: string, target: string): Binding => ({
  binding_type: 'view', source_control_name: source, source_property_name: property, target_property_name: target,
});
const has = (variable: string): string => '(not (' + variable + ' = \'\'))';
const ancestor = (page: number): `$${string}` => `$ancestor_${page}`;
const peer = (page: number): `$${string}` => `$peer_${page}`;
const reset = (page: number): `$${string}` => `$reset_${page}`;

export const readingInputName = (native: string): `$${string}` => `$read_${native}`;
const property = (index: number): string => '#open_' + index;

/** A selected link owns its child factory. Clearing that selection releases the whole suffix. */
export function compileReadingPages(
  nodes: ReadonlyMap<JSX.Element, IrNode>, document: Document, routeValues: PreparedValues['routeValues'],
): void {
  const groups = new Map<string, [JSX.Element, IrNode][]>();

  for (const [element, node] of nodes) {
    const key = element.props.__readingKey;

    if (typeof key !== 'string') { continue; }

    const group = groups.get(key) ?? [];

    group.push([element, node]); groups.set(key, group);
  }

  if (!groups.size) { return; }

  for (const [ordinal, group] of [...groups.values()].entries()) {
    const prefix = 'reading_' + ordinal + '_';
    const frame = (page: number): string => prefix + 'page_' + page;
    const pages = new Map<number, Page>();
    let initial = -1;
    const root = group.find(([element]) => element.props.__readingKind === 'root');
    const route = root && routeValues.get(root[0]);
    const layout = root && route && readingLayout(document, root[1].name, route.source, prefix);
    const controls = new ControlIndex(document);

    for (const [element, node] of group) {
      const { __readingKind: kind, __readingPage: page, __readingInitial: entry } = element.props;

      if (kind === 'root' && typeof entry === 'number') { initial = entry; }

      if (kind === 'page' && typeof page === 'number') { pages.set(page, { name: node.name, inputs: [] }); }

      if (kind === 'rootBack' || kind === 'localBack') {
        controls.replace(node.name, (object) => {
          const [[name, control]] = Object.entries(object);

          return { [name]: { ...control, ignored: kind === 'rootBack' ? has('$read_parent') : '($read_parent = \'\')' } };
        });
      }
    }

    if (!pages.has(initial)) { throw new Error('Missing initial reading page.'); }

    const resets = new Set<number>();

    for (const [element, node] of group) {
      if (element.props.__readingKind !== 'input' || node.kind !== 'swap') { continue; }

      const { __readingPage: page, __readingIndex: index, __readingAction: action, __readingTarget: target } = element.props;

      if (typeof page !== 'number' || typeof index !== 'number' || typeof action !== 'string') { throw new Error('Invalid reading link.'); }

      pages.get(page)!.inputs.push({ name: swapControlName(document.namespace, node.id), index, action,
        ...typeof target === 'number' ? { target } : {} });

      if (action === 'RESET' && typeof target === 'number') { resets.add(target); }
    }

    const ids = [...pages.keys()];
    const flags = [...ids.map(ancestor), ...ids.map(peer), ...[...resets].map(reset)];
    const carry = ['$read_scope', '$read_parent', ...flags];

    for (const [page, { name, inputs }] of pages) {
      const variables: Control = {};
      const factories: ControlEntry[] = [];
      const bindings: Binding[] = [];
      const keys: string[] = [];

      for (const { name: native, index, action, target } of inputs) {
        const groupVars: Record<string, unknown>[] = [];
        const back = action === 'GO_BACK';
        const replaces = action === 'REPLACE';
        const resetsTrail = action === 'RESET';
        const self = target === page && !resetsTrail;
        const returns = target === undefined || self
          ? []
          : resetsTrail
            ? [reset(target)]
            : replaces ? [peer(target), ancestor(target)] : [ancestor(target)];
        const dynamic = readingInputName(native);

        variables[dynamic] = '($read_scope + \'_i' + index + '\')';

        for (const address of returns) { groupVars.push({ requires: has(address), $read_group: address }); }

        controls.replace(native, (entry) => {
          const [[, control]] = Object.entries(entry);

          return { [dynamic]: { ...control, '$read_group|default': back ? '$read_parent' : '$read_scope',
            ...(groupVars.length ? { variables: groupVars } : {}), 'toggle_name': '$read_group',
            ...(resetsTrail && target === page ? { ignored: '(' + reset(page) + ' = $read_scope)' } : {}),
            'toggle_group_default_selected': -1, 'toggle_default_state': false, 'toggle_group_forced_index': index } };
        });

        if (target === undefined || self) { continue; }

        const condition = returns.map(has).join(' or ');
        const selected = property(index);

        keys.push(selected);
        bindings.push(view(dynamic, '#toggle_state', selected));
        const pass: Control = { $read_scope: '$read_next', $read_parent: '$read_back' };

        // The child's factory arguments are evaluated after the return decision.
        // Keep the condition on its parent so writes for the next trail cannot mask it.
        if (resetsTrail) {
          Object.assign(pass, Object.fromEntries(ids.flatMap(id => [[ancestor(id), ''], [peer(id), '']])));
          pass[reset(target)] = '$read_next';
        } else if (replaces) {
          pass[peer(page)] = '$read_from';
        } else {
          Object.assign(pass, Object.fromEntries(ids.map(id => [peer(id), ''])));
          pass[ancestor(page)] = '$read_from';
        }

        // A typed factory resolves its target when selected, including links in a cycle.
        factories.push({ ['branch_' + index]: { type: 'panel', ...(condition && { ignored: '(' + condition + ')' }),
          $read_next: '($read_scope + \'x\')', $read_from: '$read_scope',
          $read_back: resetsTrail ? '' : replaces ? '$read_parent' : '$read_scope', controls: [
            { ['children_' + index]: { type: 'collection_panel', size: ['100%', '100%'], ...pass,
              property_bag: { '#read_selected': 0, '#read_pages_0': [], '#read_pages_1': ['page'] },
              factory: { name: 'make_' + index, control_ids: { page: document.namespace + '.' + frame(target) }, factory_variables: carry },
              bindings: [view('$read_reader', '(' + selected + ' * 1)', '#read_selected'),
                { binding_type: 'view', source_property_name: '(\'#read_pages_\' + #read_selected)', target_property_name: '#collection_length' }] } },
          ] } });
      }

      controls.replace(name, (original) => {
        // The page and its overlay share one visibility binding. A list in the
        // overlay can populate as soon as the page mounts.
        const front: Control = { type: 'panel', controls: [layout?.place(original) ?? original, ...(layout?.overlay ?? [])] };
        const readers: ControlEntry[] = [];

        if (layout && route) { variables[layout.variable] = route.names[page]; }

        if (keys.length) {
          const active = '(' + keys.reduce((a, b) => '(' + a + ' or ' + b + ')') + ' = false)';

          variables.$read_reader = '($read_scope + \'_state\')';
          readers.push({ $read_reader: { type: 'panel', size: [0, 0],
            property_bag: Object.fromEntries(keys.map(key => [key, false])), bindings } });
          front.visible = '#visible'; front.property_bag = { '#visible': true };
          front.bindings = [view('$read_reader', active, '#visible')];
        }

        // Both the starting control and a factory cell supply the scope to this child.
        document[frame(page)] = { type: 'panel', controls: [{ reading: { type: 'panel', ...variables, controls: [
          ...readers, { front }, ...factories,
        ] } }] };

        if (page !== initial) { return { [name]: { type: 'panel', ignored: true } }; }

        const scope = document.namespace + '_' + prefix;

        return { ['start@' + document.namespace + '.' + frame(initial)]: {
          $read_scope: scope, $read_parent: '', ...Object.fromEntries(flags.map(flag => [flag, ''])),
          ...(resets.has(initial) ? { [reset(initial)]: scope } : {}),
        } };
      });
    }
  }
}
