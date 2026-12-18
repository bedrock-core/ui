import { FORM_COLLECTION, FORM_DETAILS_BINDING, indicatorTag } from '@bedrock-core/ui-runtime/compile';
import { ControlIndex } from '../../control-index';
import { pressObservers, rowPrefix } from '../../client-press';
import type { Binding, ControlEntry } from '../../jsonui';
import { collectKind } from '../../nodes';
import type { ListNode } from '../../nodes/primitives/list';
import { entryControl } from '../../nodes/utils/shared';
import type { Emit } from '../../nodes/utils/types';

// Direct collection reads initialize when the factory mounts, including on a
// fresh form. A second view binding would depend on a later refresh.
const read = (binding_name: string, binding_name_override: string): Binding => ({
  binding_type: 'collection', binding_collection_name: FORM_COLLECTION,
  binding_name, binding_name_override, binding_condition: 'always',
});

export function collectionStack(node: ListNode, tag: string, entry: ControlEntry, ctx: Emit): ControlEntry {
  const stack = entryControl(entry);
  const template = entryControl(stack.controls![0]);
  const name = node.name + '_row';
  const bytes = tag.length / 2 * 3;
  const index = new ControlIndex({ namespace: ctx.ns, [name]: template });
  const tags = [tag];
  const indicator = collectKind(node, 'panel').find(panel => panel.collectionIndicator);
  let visible = `(('%.${String(bytes)}s' * #form_button_text) = $tag)`;

  if (indicator) {
    const marked = indicatorTag(tag);
    const match = rowPrefix(marked);

    tags.push(marked);
    visible = `(${visible} or ${match})`;
    index.replace(indicator.name, (face) => {
      const panel = entryControl(face);

      panel.visible = '#visible';
      panel.property_bag = { '#visible': false };
      panel.bindings = [{ ...FORM_DETAILS_BINDING }, read(match, '#visible')];

      return face;
    });
  }

  for (const label of collectKind(node, 'text')) {
    if (label.collection) { index.replace(label.name, face => collectionField(face, 'label')); }
  }

  for (const icon of collectKind(node, 'image')) {
    if (icon.collection) { index.replace(icon.name, face => collectionField(face, 'icon')); }
  }

  for (const button of collectKind(node, 'button')) {
    if (!button.collection) { continue; }

    index.replace(button.name, (face) => {
      const press = entryControl(face).controls![0].press;

      press.button_mappings = [
        { from_button_id: 'button.menu_select', to_button_id: 'button.form_button_click', mapping_type: 'pressed' },
        { from_button_id: 'button.menu_ok', to_button_id: 'button.form_button_click', mapping_type: 'focused' },
      ];
      press.bindings = [{ ...FORM_DETAILS_BINDING }];

      if (button.pressEvents) { press.controls!.push(...pressObservers(button.pressEvents, tags)); }

      return face;
    });
  }

  ctx.defs[name] = {
    ...template, $tag: tag,
    bindings: [{ ...FORM_DETAILS_BINDING }, read(visible, '#visible')],
  };

  delete stack.controls;
  stack.collection_name = FORM_COLLECTION;
  stack.factory = { name: 'buttons', control_ids: { button: ctx.ns + '.' + name } };
  stack.bindings = [{ binding_name: '#form_button_contents', binding_name_override: '#collection_length', binding_condition: 'always_when_visible' }];

  return entry;
}

function collectionField(face: ControlEntry, field: 'label' | 'icon'): ControlEntry {
  const control = entryControl(face);

  if (field === 'label') {
    control.text = '#text';
    control.localize = false;
    control.bindings = [{ ...FORM_DETAILS_BINDING }, read('#form_button_text', '#text')];
  } else {
    delete control.texture;
    control.bindings = [
      { ...FORM_DETAILS_BINDING },
      read('#form_button_texture', '#texture'),
      read('#form_button_texture_file_system', '#texture_file_system'),
      read('(not ((#form_button_texture = \'\') or (#form_button_texture = \'loading\')))', '#visible'),
    ];
  }

  return face;
}
