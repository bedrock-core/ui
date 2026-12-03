import { Button, Container, Hotbar, PlayerInventory, Slot, Text, useState, type FunctionComponent } from '@bedrock-core/ui-runtime';
import { describe, expect, it } from 'vitest';
import { compileScreen } from '../compile';
import { buildUiPack } from '../pack';
import { definition, modification } from '../__fixtures__/helpers';
import type { Control, ControlEntry } from '../jsonui';

describe('virtual container compilation', () => {
  const screenWithSlots = (count: number, liveText = false): FunctionComponent => () => {
    const [value] = useState('value');

    return Container({
      virtual: true, title: 'Inventory', width: 300, height: 180, flexDirection: 'row', wrap: 'wrap',
      children: [
        ...Array.from({ length: count }, () => Slot({ role: 'both' })),
        ...liveText ? [Text({ maxLength: 12, children: value })] : [],
      ],
    });
  };

  it('emits the full native allocation and registration at the 54-slot boundary', () => {
    const screen = compileScreen(screenWithSlots(53), { namespace: 'virtual', name: 'inventory' });

    expect(screen.host).toEqual({ kind: 'virtual' });
    expect(screen.allocation).toMatchObject({ drawn: 53, sentinels: 1, size: 54 });
    expect(screen.registration).toMatchObject({
      key: 'virtual:inventory', kind: 'virtual', title: 'Inventory',
      container: { namespace: 'virtual', layoutId: screen.layoutId, size: 54 },
    });
  });

  it('counts dynamic channels against the native budget', () => {
    expect(compileScreen(screenWithSlots(52, true), { name: 'fits' }).allocation.size).toBe(54);
    expect(() => compileScreen(screenWithSlots(53, true), { name: 'overflow' })).toThrow('1..54');
    expect(() => compileScreen(screenWithSlots(54), { name: 'too_many_items' })).toThrow('1..54');
  });

  it('links desktop and Pocket large-chest shells with ordinary-container fallback', () => {
    const compiled = compileScreen(screenWithSlots(40), { namespace: 'virtual', name: 'large' });
    const pack = buildUiPack([compiled], 'virtual');
    const chest = pack.hooks.find(hook => hook.file === 'ui/chest_screen.json');

    expect(chest?.document['large_chest_screen@common.inventory_screen_common']).toBeDefined();
    expect(JSON.stringify(pack.documents)).toContain('chest.large_chest_panel');
    expect(JSON.stringify(pack.documents)).toContain('pocket_containers.large_chest_panel');
  });

  it('routes virtual screens through their native screen and collection alongside entity containers', () => {
    const Virtual: FunctionComponent = () => {
      const [text] = useState('Value');

      return Container({ virtual: true, children: [
        Slot({}), Slot({ role: 'output' }), Button({ onPress: () => undefined, children: Text({ children: 'Press' }) }),
        Text({ maxLength: 12, width: 100, children: text }), PlayerInventory({}), Hotbar({}),
      ] });
    };
    const Entity: FunctionComponent = () => Container({ entity: 'mixed:crate', children: Slot({}) });
    const virtual = compileScreen(Virtual, { namespace: 'mixed', name: 'virtual', testMetadata: true });
    const pack = buildUiPack([virtual, compileScreen(Entity, { namespace: 'mixed', name: 'entity' })], 'mixed');
    const hook = pack.hooks.find(output => output.file === 'ui/virtual_container_screen.json')!;
    const shell = hook.document['virtual_container_screen@common.inventory_screen_common'];

    expect(shell).toMatchObject({ variables: [
      { requires: '$desktop_screen', $screen_content: 'mixed__ui_support.core_ui_router_virtual_root_virtual' },
      { requires: '$pocket_screen', $screen_content: 'mixed__ui_support.core_ui_router_virtual_root_pocket_virtual' },
    ] });
    expect(hook.document.panel_top_half).toMatchObject({ modifications: [{ array_name: 'controls', operation: 'insert_back' }] });

    const router = pack.documents.find(output => output.file.endsWith('_router.json'))!.document;

    expect(router.mixed_host_virtual).toMatchObject({ collection_name: 'virtual_container_items' });
    expect(router.mixed_host_entity).toMatchObject({ collection_name: 'container_items' });
    const support = pack.documents.find(output => output.file.includes('/support/'))!.document;
    const specialized = Object.fromEntries(Object.entries(support).filter(([name]) => name.split('@')[0].endsWith('_virtual')));

    expect(JSON.stringify(specialized)).not.toContain('"container_items"');
    expect(JSON.stringify(specialized)).toContain('virtual_container.desktop_panel');
    expect(JSON.stringify(specialized)).toContain('virtual_container.pocket_panel');
    expect(JSON.stringify(specialized)).toContain('virtual_container.panel_top_half');
    expect(JSON.stringify(specialized)).toContain('"$item_collection_name":"virtual_container_items"');
    expect(JSON.stringify(specialized)).toContain('"binding_collection_name":"virtual_container_items"');
    const linked = pack.screens.find(screen => screen.name === 'virtual')!;

    expect(JSON.stringify(linked.document)).toContain('"$item_collection_name":"inventory_items"');
    expect(JSON.stringify(linked.document)).toContain('"$item_collection_name":"hotbar_items"');
    expect(JSON.stringify(linked.document)).not.toContain('"container_items"');
    expect(JSON.stringify(linked.document)).toContain('core_ui_chest_slot_host_virtual');
    expect(JSON.stringify(linked.testMetadata)).toContain('core_ui_chest_slot_host_virtual');
    expect(JSON.stringify(pack.screens.find(screen => screen.name === 'entity')!.document)).not.toContain('slot_host_virtual');
  });

  it('requires exactly one container host', () => {
    expect(() => Container({ virtual: true, entity: 'virtual:entity' })).toThrow('cannot also name');
    expect(() => Container({ virtual: true, block: 'virtual:block' })).toThrow('cannot also name');
  });

  it('never instantiates a collection owned by another native screen, even behind a visibility gate', () => {
    const Entity: FunctionComponent = () => Container({ entity: 'scope:crate', children: Slot({}) });
    const Block: FunctionComponent = () => Container({ block: 'scope:crate', children: Slot({}) });
    const Virtual: FunctionComponent = () => Container({ virtual: true, children: Slot({}) });
    const pack = buildUiPack([Entity, Block, Virtual].map((screen, index) => compileScreen(screen, {
      namespace: 'scope', name: ['entity', 'block', 'virtual'][index],
    })), 'scope');
    const router = pack.documents.find(output => output.file.endsWith('_router.json'))!.document;
    const scopes = [
      ['ui/chest_screen.json', 'small_chest_panel_top_half', 'container_items'],
      ['ui/data_driven_container_screen.json', 'panel_top_half', 'container_items'],
      ['ui/virtual_container_screen.json', 'panel_top_half', 'virtual_container_items'],
    ] as const;

    for (const [file, target, owned] of scopes) {
      const hook = pack.hooks.find(output => output.file === file)!;
      const insertion = modification(hook.document, target).modifications[0].value![0] as ControlEntry;
      const collections = new Set<string>();
      const visit = (control: Control): void => {
        if (control.collection_name !== undefined) collections.add(control.collection_name);
        for (const binding of control.bindings ?? []) {
          if (binding.binding_collection_name !== undefined) collections.add(binding.binding_collection_name);
        }
        for (const entry of control.controls ?? []) {
          for (const [name, child] of Object.entries(entry)) {
            const reference = name.split('@')[1];

            if (reference?.startsWith(`${router.namespace}.`)) visit(definition(router, reference.split('.')[1]));
            visit(child);
          }
        }
      };

      visit({ controls: [insertion] });
      expect([...collections], file).toEqual([owned]);
    }
  });

  it('checks title limits in UTF-8 bytes', () => {
    const Valid: FunctionComponent = () => Container({ virtual: true, title: 'é'.repeat(128) });
    const TooLong: FunctionComponent = () => Container({ virtual: true, title: 'é'.repeat(129) });

    expect(compileScreen(Valid, { name: 'title' }).registration?.title).toHaveLength(128);
    expect(() => compileScreen(TooLong, { name: 'long_title' })).toThrow('256 UTF-8 bytes');
  });
});
