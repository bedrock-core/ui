import type { FileArtifact, PackInfo, PackOutputContext } from '@bedrock-core/builder';
import type { HostDefinition, ProtocolItem } from './compile.ts';

type Json = Extract<FileArtifact, { kind: 'json' }>['value'];
type Document = Record<string, Json>;
type HostTarget = { pack: string; file: string; document: Document; host: Document; description: Document };

function object(value: Json | undefined): Document | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}

export async function publishHosts(context: PackOutputContext, owners: readonly PackInfo[], hosts: HostDefinition[],
  items: Record<string, ProtocolItem[]>, writtenItems: Set<string>): Promise<void> {
  if (!hosts.length) {
    return;
  }

  const byType = new Map<string, HostTarget>();

  for (const owner of owners) {
    for (const file of context.files(owner.id, ['entities/**/*.json', 'blocks/**/*.json'])) {
      const kind = /^(entities|blocks)\/.*\.json(?:c|5)?$/i.exec(file)?.[1];

      if (!kind || !hosts.some(host => host.kind === (kind === 'entities' ? 'entity' : 'block'))) {
        continue;
      }

      const document = object(await context.readJson(owner.id, file));
      const host = object(document?.[kind === 'entities' ? 'minecraft:entity' : 'minecraft:block']);
      const description = object(host?.description);

      if (!document || !host || !description || typeof description.identifier !== 'string') {
        continue;
      }

      const key = kind + ':' + description.identifier;

      if (byType.has(key)) {
        throw new Error('UI host ' + description.identifier + ' has multiple definitions');
      }

      byType.set(key, { pack: owner.id, file, document, host, description });
    }
  }

  const claims = new Set<string>();
  const destinations = new Map<string, Set<string>>();

  const addItems = (pack: string, namespace: string): void => {
    const namespaces = destinations.get(pack) ?? new Set();

    namespaces.add(namespace);
    destinations.set(pack, namespaces);
  };

  for (const host of hosts) {
    if (host.kind === 'virtual') {
      const byNamespace = owners.filter(owner => owner.namespace === host.namespace);
      const candidates = byNamespace.length ? byNamespace : owners;

      if (candidates.length !== 1) {
        throw new Error('Virtual screen ' + host.name + ' requires one owning behavior pack');
      }

      addItems(candidates[0].id, host.namespace);
      continue;
    }

    const key = (host.kind === 'entity' ? 'entities' : 'blocks') + ':' + host.type;
    const target = byType.get(key);

    if (!target) {
      throw new Error('Screen ' + host.name + ' names ' + host.kind + ' ' + host.type + ' outside its linked behavior packs');
    }

    if (claims.has(key)) {
      throw new Error('UI host ' + host.type + ' is claimed by multiple screens');
    }

    claims.add(key);
    const components = object(target.host.components) ?? {};

    target.host.components = components;

    if (host.kind === 'entity') {
      components['minecraft:inventory'] = {
        ...object(components['minecraft:inventory']), container_type: 'container', inventory_size: host.size, private: false,
      };
      target.description.properties = {
        ...object(target.description.properties),
        [host.layoutProperty]: { type: 'int', range: [0, host.maxLayout], default: host.layoutId },
      };
    } else {
      if (components['minecraft:crafting_table']) {
        throw new Error('UI host ' + host.type + ' cannot combine minecraft:crafting_table and minecraft:block_entity');
      }

      if (host.size > host.blockSlotLimit) {
        throw new Error('Screen ' + host.name + ' needs ' + host.size + ' slots; blocks hold ' + host.blockSlotLimit);
      }

      components['minecraft:block_entity'] = {
        ...object(components['minecraft:block_entity']), container: { slot_count: host.size }, dynamic_properties: true,
      };
      target.description.states = { ...object(target.description.states), [host.layoutProperty]: [String(host.layoutId), 'none'] };
    }

    context.replaceJson(target.pack, target.file, target.document);
    addItems(target.pack, host.type.split(':')[0]);
  }

  for (const [pack, namespaces] of destinations) {
    for (const namespace of namespaces) {
      for (const { role, document } of items[namespace] ?? []) {
        const path = 'items/core-ui/' + namespace + '/' + role + '.json';
        const key = pack + '/' + path;

        if (!writtenItems.has(key)) {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Runtime protocol items are JSON-compatible definitions.
          context.emit({ kind: 'json', pack, path, value: document as Json, pretty: context.pretty });
          writtenItems.add(key);
        }
      }
    }
  }
}
