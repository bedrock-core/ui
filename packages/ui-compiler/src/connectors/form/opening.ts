import { FULL, topLeft } from '../../faces';
import type { ControlEntry } from '../../jsonui';
import { type TemplateControl } from '../../support/types';
import { MODAL_COLLECTION } from './entry';

/**
 * Text a modal shows until its live twin has some.
 *
 * The client runs no `view` binding until its first refresh, and string
 * operations do not run inside a `collection` binding, so text cut out of a
 * native row is blank when the form opens. The runtime sends that text on a row
 * of its own, which a direct collection read shows at once. The first refresh
 * fills the live control, and this one hides.
 *
 * @param live - The sibling that takes over.
 * @param property - The sibling's text property, empty until it is filled.
 * @param row - The opening row's index in `custom_form`.
 * @param content - The control drawing the text, read in that row's context.
 */
export const openingText = <Content extends ControlEntry | Record<string, TemplateControl>>(live: string, property: string, row: number | `$${string}`, content: Content) => ({
  type: 'stack_panel' as const,
  orientation: 'vertical' as const,
  size: FULL,
  ...topLeft,
  collection_name: MODAL_COLLECTION,
  visible: '#visible',
  property_bag: { '#visible': true },
  bindings: [{
    binding_type: 'view' as const,
    source_control_name: live,
    source_property_name: `(${property} = '')`,
    target_property_name: '#visible',
    resolve_sibling_scope: true,
    binding_condition: 'always' as const,
  }],
  controls: [{ cell: { type: 'panel' as const, size: FULL, ...topLeft, collection_index: row, controls: [content] } }],
});
