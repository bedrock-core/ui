import { IDENTITY } from '@bedrock-core/ui-runtime/compile';
import type { CompiledScreen } from '../../compile';
import type { Control, Document, Modified } from '../../jsonui';
import { createSupportLinker, type UiSupport } from '../../support/link';
import { CHEST_HOST, chestRouter, type ChestHook, type ChestRouting, VIRTUAL_COLLECTION, VIRTUAL_HOOK } from './index';

export interface CompiledContainerPack extends ChestRouting {
  screens: CompiledScreen[];
  support: UiSupport;
}

/** The common container shell mounts every addon's insertion on the vanilla top half. */
const shellHook = (hook: ChestHook): Document => {
  const block = hook.namespace === 'data_driven_container';
  const virtual = hook.namespace === 'virtual_container';
  const collection = virtual ? VIRTUAL_COLLECTION : CHEST_HOST.collection;
  const identity = block ? '#core_ui_ddc_identity' : '#core_ui_identity';
  const root = virtual ? 'virtual_root' : block ? 'block_root' : 'chest_root';
  const hideVanilla: Modified = {
    modifications: [{
      array_name: 'bindings', operation: 'insert_back', value: [
        { binding_type: 'collection_details', binding_collection_name: collection },
        {
          binding_name: '#item_durability_total_amount', binding_name_override: identity,
          binding_type: 'collection', binding_collection_name: collection,
        },
        { binding_type: 'view', source_property_name: `(not (${identity} = ${IDENTITY.sentinel}))`, target_property_name: '#visible' },
      ],
    }],
  };

  const document: Document = {
    namespace: hook.namespace,
    [`${virtual ? 'virtual_container_screen' : block ? 'screen' : 'small_chest_screen'}@common.inventory_screen_common`]: {
      '$close_on_player_hurt|default': true,
      '$use_custom_pocket_toast|default': false,
      'close_on_player_hurt': '$close_on_player_hurt',
      'use_custom_pocket_toast': '$use_custom_pocket_toast',
      'variables': [
        {
          requires: '$desktop_screen', $screen_content: `core_ui_router.${root}`,
          $screen_bg_content: 'common.screen_background', $screen_background_alpha: 0.4,
        },
        {
          requires: '$pocket_screen', $use_custom_pocket_toast: true,
          $screen_content: `core_ui_router.${root}_pocket`,
        },
      ],
    },
    [block || virtual ? 'container_label' : 'chest_label']: hideVanilla,
    [block || virtual ? 'item_grid' : 'small_chest_grid']: structuredClone(hideVanilla),
  };

  if (!block && !virtual) {
    document['large_chest_screen@common.inventory_screen_common'] = {
      '$close_on_player_hurt|default': true,
      '$use_custom_pocket_toast|default': false,
      'close_on_player_hurt': '$close_on_player_hurt',
      'use_custom_pocket_toast': '$use_custom_pocket_toast',
      'variables': [
        {
          requires: '$desktop_screen', $screen_content: 'core_ui_router.large_chest_root',
          $screen_bg_content: 'common.screen_background', $screen_background_alpha: 0.4,
        },
        {
          requires: '$pocket_screen', $use_custom_pocket_toast: true,
          $screen_content: 'core_ui_router.large_chest_root_pocket',
        },
      ],
    };
  }

  return document;
};

/** Links native container cells and both UI profiles into the addon's own pack. */
export function buildContainerPack(screens: readonly CompiledScreen[], addon: string): CompiledContainerPack {
  if (screens.some(screen => screen.addon !== addon)) { throw new Error('A container pack must contain screens from one addon namespace.'); }

  const linker = createSupportLinker(addon);
  const linked = screens.map(screen => ({
    ...screen,
    document: linker.link(screen.document, screen.host.kind === 'virtual' ? VIRTUAL_COLLECTION : undefined),
    faces: linker.link<Record<string, Control>>(screen.faces, screen.host.kind === 'virtual' ? VIRTUAL_COLLECTION : undefined),
    ...screen.testMetadata === undefined
      ? {}
      : {
          testMetadata: {
            ...screen.testMetadata,
            controls: screen.testMetadata.controls.map(control => ({
              ...control, paths: control.paths.map(path => linker.path(path, screen.host.kind === 'virtual' ? VIRTUAL_COLLECTION : undefined)),
            })),
          },
        },
  }));
  const routing = chestRouter(screens, addon, { ...CHEST_HOST, routerNamespace: `${addon}__containers` });
  const hooks = routing.hooks.map(hook => ({
    file: hook.file,
    document: linker.link({
      ...shellHook(CHEST_HOST.hooks.find(candidate => candidate.file === hook.file) ?? VIRTUAL_HOOK), ...hook.document,
    }, hook.file === VIRTUAL_HOOK.file ? VIRTUAL_COLLECTION : undefined),
  }));

  // Pack order may select either addon's shell. Each references the same vanilla
  // insertion panels, so it reaches all registered addon roots in either order.
  return { ...routing, hooks, router: linker.link(routing.router), screens: linked, support: linker.support() };
}
