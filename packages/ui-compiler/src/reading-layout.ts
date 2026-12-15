import type { Control, ControlEntry, Document } from './jsonui';

/** Route-dependent siblings share a definition and mount with the current page. */
export function readingLayout(document: Document, navigator: string, source: string, prefix: string): {
  variable: `$${string}`;
  place: (body: ControlEntry) => ControlEntry;
  overlay: ControlEntry[];
} {
  const variable = `$${prefix}value` as const;
  const subscribers = new Set<Control>();
  const visited = new Set<Control>();
  const namespace = document.namespace + '.';

  function subscribes(reference: unknown): boolean {
    if (typeof reference !== 'string' || !reference.startsWith(namespace)) { return false; }

    const target = document[reference.slice(namespace.length)];

    if (!target || typeof target === 'string' || 'modifications' in target) { return false; }

    bind(target);

    return subscribers.has(target);
  }

  function bind(control: Control): void {
    if (visited.has(control)) { return; }

    visited.add(control);

    for (const binding of control.bindings ?? []) {
      if (binding.source_control_name !== source) { continue; }

      binding.source_control_name = variable;
      subscribers.add(control);
    }

    // A scroll references its stack by name. Factory rows need the same
    // page-local source as inline children when the stack creates them.
    if (subscribes(control.$scrolling_content)) { subscribers.add(control); }

    const factory = control.factory;

    if (factory?.control_ids && Object.values(factory.control_ids).some(subscribes)) {
      factory.factory_variables = [...new Set([...(factory.factory_variables ?? []), variable])];
      subscribers.add(control);
    }

    for (const entry of control.controls ?? []) {
      for (const child of Object.values(entry)) {
        bind(child);

        if (subscribers.has(child)) { subscribers.add(control); }
      }
    }
  }

  for (const control of Object.values(document)) {
    if (typeof control !== 'string' && !('modifications' in control)) { bind(control); }
  }

  const overlay: ControlEntry[] = [];
  let placement: Control | undefined;

  function detach(parent: Control): boolean {
    const siblings = parent.controls ?? [];
    const root = siblings.find(entry => entry[navigator])?.[navigator];

    if (!root) { return siblings.some(entry => Object.values(entry).some(detach)); }

    parent.controls = siblings.filter((entry) => {
      if (entry[navigator] || !Object.values(entry).some(child => subscribers.has(child))) { return true; }

      overlay.push(entry);

      return false;
    });

    if (overlay.length) {
      const { size, offset, anchor_from, anchor_to } = root;

      placement = { size, offset, anchor_from, anchor_to };
      Object.assign(root, { size: ['100%', '100%'], offset: [0, 0], anchor_from: 'top_left', anchor_to: 'top_left' });
    }

    return true;
  }

  const screen = document.screen;

  if (typeof screen !== 'string' && !('modifications' in screen)) { detach(screen); }

  const name = prefix + 'overlay';

  if (overlay.length) { document[name] = { type: 'panel', controls: overlay }; }

  return {
    variable,
    place: (body: ControlEntry): ControlEntry => placement
      ? { body: { type: 'panel', ...placement, controls: [body] } }
      : body,
    overlay: overlay.length ? [{ ['overlay@' + document.namespace + '.' + name]: {} }] : [],
  };
}
