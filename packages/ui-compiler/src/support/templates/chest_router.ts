import { IDENTITY } from '@bedrock-core/ui-runtime/compile';
import type { TemplateContext, TemplateControl, TemplateDefinition, TemplateModule } from '../types';

const largeChestRoot = (profile: 'desktop' | 'pocket', { ref }: TemplateContext): TemplateDefinition => ({
  control: {
    type: 'panel', size: ['100%', '100%'],
    controls: [
      {
        vanilla: {
          type: 'stack_panel', orientation: 'vertical', size: ['100%', '100%'], collection_name: 'container_items',
          controls: [{ [`gate@${ref(`core_ui_router.large_vanilla_gate_${profile}`)}`]: { collection_index: 0 } }],
        },
      },
      { [`claimed@${ref('core_ui_router.claimed_host')}`]: {} },
    ],
  },
});

const virtualRoot = (profile: 'desktop' | 'pocket', { ref }: TemplateContext): TemplateDefinition => ({
  control: {
    type: 'panel', size: ['100%', '100%'],
    controls: [
      ...['vanilla', 'claimed'].map((kind): Record<string, TemplateControl> => ({
        [kind]: {
          type: 'stack_panel', orientation: 'vertical', size: ['100%', '100%'], collection_name: 'container_items',
          controls: [{ [`gate@${ref(`core_ui_router.virtual_${kind}_gate${kind === 'vanilla' ? `_${profile}` : ''}`)}`]: { collection_index: 0 } }],
        },
      })),
    ],
  },
});

export default {
  'core_ui_router.virtual_root': (context): TemplateDefinition => virtualRoot('desktop', context),
  'core_ui_router.virtual_root_pocket': (context): TemplateDefinition => virtualRoot('pocket', context),
  'core_ui_router.virtual_vanilla_gate_desktop': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'), control: { controls: [{ 'vanilla@virtual_container.desktop_panel': {} }] },
  }),
  'core_ui_router.virtual_vanilla_gate_pocket': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'), control: { controls: [{ 'vanilla@virtual_container.pocket_panel': {} }] },
  }),
  'core_ui_router.virtual_claimed_gate': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.claimed_gate'),
    control: {
      controls: [{
        'roots@virtual_container.panel_top_half': {
          size: ['100%', '100%'], offset: [0, 0], anchor_from: 'center', anchor_to: 'center',
        },
      }],
    },
  }),
  'core_ui_router.large_chest_root': (context): TemplateDefinition => largeChestRoot('desktop', context),
  'core_ui_router.large_chest_root_pocket': (context): TemplateDefinition => largeChestRoot('pocket', context),
  'core_ui_router.large_vanilla_gate_desktop': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'), control: { controls: [{ 'vanilla@chest.large_chest_panel': {} }] },
  }),
  'core_ui_router.large_vanilla_gate_pocket': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'), control: { controls: [{ 'vanilla@pocket_containers.large_chest_panel': {} }] },
  }),
  'core_ui_router.vanilla_host_desktop': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'stack_panel',
      orientation: 'vertical',
      size: [
        '100%',
        '100%',
      ],
      collection_name: 'container_items',
      controls: [
        {
          ['gate@' + ref('core_ui_router.vanilla_gate_desktop')]: {
            collection_index: 0,
          },
        },
      ],
    },
  }),
  'core_ui_router.vanilla_host_pocket': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'stack_panel',
      orientation: 'vertical',
      size: [
        '100%',
        '100%',
      ],
      collection_name: 'container_items',
      controls: [
        {
          ['gate@' + ref('core_ui_router.vanilla_gate_pocket')]: {
            collection_index: 0,
          },
        },
      ],
    },
  }),
  'core_ui_router.claimed_host': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'stack_panel',
      orientation: 'vertical',
      size: [
        '100%',
        '100%',
      ],
      collection_name: 'container_items',
      controls: [
        {
          ['gate@' + ref('core_ui_router.claimed_gate')]: {
            collection_index: 0,
          },
        },
      ],
    },
  }),
  'core_ui_router.vanilla_gate': (): TemplateDefinition => ({
    control: {
      type: 'panel',
      size: [
        '100%',
        '100%',
      ],
      bindings: [
        {
          binding_type: 'collection_details',
          binding_collection_name: 'container_items',
        },
        {
          binding_name: '#item_durability_total_amount',
          binding_name_override: '#identity',
          binding_type: 'collection',
          binding_collection_name: 'container_items',
        },
        {
          binding_type: 'view',
          source_property_name: `(not (#identity = ${IDENTITY.sentinel}))`,
          target_property_name: '#visible',
        },
      ],
    },
  }),
  'core_ui_router.vanilla_gate_desktop': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'),
    control: {
      controls: [
        {
          'vanilla@chest.small_chest_panel': {},
        },
      ],
    },
  }),
  'core_ui_router.vanilla_gate_pocket': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'),
    control: {
      controls: [
        {
          'vanilla@pocket_containers.small_chest_panel': {},
        },
      ],
    },
  }),
  'core_ui_router.claimed_gate': (): TemplateDefinition => ({
    control: {
      type: 'panel',
      size: [
        '100%',
        '100%',
      ],
      controls: [
        {
          'roots@chest.small_chest_panel_top_half': {
            size: [
              '100%',
              '100%',
            ],
            offset: [
              0,
              0,
            ],
            anchor_from: 'center',
            anchor_to: 'center',
          },
        },
      ],
      bindings: [
        {
          binding_type: 'collection_details',
          binding_collection_name: 'container_items',
        },
        {
          binding_name: '#item_durability_total_amount',
          binding_name_override: '#identity',
          binding_type: 'collection',
          binding_collection_name: 'container_items',
        },
        {
          binding_type: 'view',
          source_property_name: `(#identity = ${IDENTITY.sentinel})`,
          target_property_name: '#visible',
        },
      ],
    },
  }),
  'core_ui_router.chest_root': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'panel',
      size: [
        '100%',
        '100%',
      ],
      controls: [
        {
          ['vanilla@' + ref('core_ui_router.vanilla_host_desktop')]: {},
        },
        {
          ['claimed@' + ref('core_ui_router.claimed_host')]: {},
        },
      ],
    },
  }),
  'core_ui_router.chest_root_pocket': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'panel',
      size: [
        '100%',
        '100%',
      ],
      controls: [
        {
          ['vanilla@' + ref('core_ui_router.vanilla_host_pocket')]: {},
        },
        {
          ['claimed@' + ref('core_ui_router.claimed_host')]: {},
        },
      ],
    },
  }),
  'core_ui_router.block_vanilla_host_desktop': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'stack_panel',
      orientation: 'vertical',
      size: [
        '100%',
        '100%',
      ],
      collection_name: 'container_items',
      controls: [
        {
          ['gate@' + ref('core_ui_router.block_vanilla_gate_desktop')]: {
            collection_index: 0,
          },
        },
      ],
    },
  }),
  'core_ui_router.block_vanilla_host_pocket': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'stack_panel',
      orientation: 'vertical',
      size: [
        '100%',
        '100%',
      ],
      collection_name: 'container_items',
      controls: [
        {
          ['gate@' + ref('core_ui_router.block_vanilla_gate_pocket')]: {
            collection_index: 0,
          },
        },
      ],
    },
  }),
  'core_ui_router.block_claimed_host': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'stack_panel',
      orientation: 'vertical',
      size: [
        '100%',
        '100%',
      ],
      collection_name: 'container_items',
      controls: [
        {
          ['gate@' + ref('core_ui_router.block_claimed_gate')]: {
            collection_index: 0,
          },
        },
      ],
    },
  }),
  'core_ui_router.block_vanilla_gate_desktop': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'),
    control: {
      controls: [
        {
          'vanilla@data_driven_container.desktop_panel': {},
        },
      ],
    },
  }),
  'core_ui_router.block_vanilla_gate_pocket': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.vanilla_gate'),
    control: {
      controls: [
        {
          'vanilla@pocket_containers.data_driven_container_panel': {},
        },
      ],
    },
  }),
  'core_ui_router.block_claimed_gate': ({ ref }): TemplateDefinition => ({
    base: ref('core_ui_router.claimed_gate'),
    control: {
      controls: [
        {
          'roots@data_driven_container.panel_top_half': {
            size: [
              '100%',
              '100%',
            ],
            offset: [
              0,
              0,
            ],
            anchor_from: 'center',
            anchor_to: 'center',
          },
        },
      ],
    },
  }),
  'core_ui_router.block_root': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'panel',
      size: [
        '100%',
        '100%',
      ],
      controls: [
        {
          ['vanilla@' + ref('core_ui_router.block_vanilla_host_desktop')]: {},
        },
        {
          ['claimed@' + ref('core_ui_router.block_claimed_host')]: {},
        },
      ],
    },
  }),
  'core_ui_router.block_root_pocket': ({ ref }): TemplateDefinition => ({
    control: {
      type: 'panel',
      size: [
        '100%',
        '100%',
      ],
      controls: [
        {
          ['vanilla@' + ref('core_ui_router.block_vanilla_host_pocket')]: {},
        },
        {
          ['claimed@' + ref('core_ui_router.block_claimed_host')]: {},
        },
      ],
    },
  }),
} satisfies TemplateModule;
