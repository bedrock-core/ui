import { FORM_COLLECTION, FORM_DETAILS_BINDING, FORM_FLAG_OFF } from '@bedrock-core/ui-runtime/compile';
import { topLeft } from '../../faces';
import type { Binding, Control, ControlEntry } from '../../jsonui';
import type { Emit } from '../types';
import { entryControl } from '../../nodes/utils/shared';

/**
 * What every mechanism on a form is made of: an entry, and the ways to read it.
 *
 * A form carries nothing while it is open. Everything alive on the screen
 * travels in the entries the engine hands back in one response, so every
 * mechanism here is the same shape — an index host naming an entry, and a
 * control under it reading that entry's own string.
 *
 * ## The one rule that is not optional
 *
 * A control owns its entry only if THE CONTROL ITSELF carries the
 * `collection_details` binding. A host above it supplying
 * `collection_index` is enough to read the entry and enough to be clicked, but
 * the press then reaches script as `canceled`, indistinguishable from Esc.
 * Every pressable control carries {@link FORM_DETAILS_BINDING}, and nothing at
 * build time can warn if it stops.
 */

/** The modal's collection, which answers in rows rather than button entries. */
export const MODAL_COLLECTION = 'custom_form';

/** Where an entry's own string arrives when a control reads it. */
export const ENTRY_PROPERTY = '#entry_value';

/** The face's placement, restated on the mechanism that replaces it. */
export const placed = (face: ControlEntry): Control => {
  const control = entryControl(face);

  return {
    size: control.size,
    ...control.min_size === undefined ? {} : { min_size: control.min_size },
    ...control.max_size === undefined ? {} : { max_size: control.max_size },
    offset: control.offset,
    anchor_from: control.anchor_from ?? topLeft.anchor_from,
    anchor_to: control.anchor_to ?? topLeft.anchor_to,
    ...control.layer === undefined ? {} : { layer: control.layer },
    ...control.visible === false ? { visible: false } : {},
  };
};

/**
 * The index host.
 *
 * `collection_index` is legal only on a direct child of a control declaring
 * `collection_name`, and `collection_name` only on a `stack_panel`
 * or a `grid`. So everything that reads an entry gets a one-child stack above
 * it: the host carries the solved placement, the child carries the index.
 */
export const entryHost = (
  name: string,
  address: number,
  cell: string,
  face: ControlEntry,
  collection: string = FORM_COLLECTION,
): ControlEntry => ({
  [name]: {
    type: 'stack_panel',
    orientation: 'vertical',
    ...placed(face),
    collection_name: collection,
    controls: [{ [`cell@${cell}`]: { collection_index: address } }],
  },
});

/**
 * The string an addressed value travels on, per collection.
 *
 * Both collections carry the value in the entry's TEXT — an action form's
 * entries under `#form_button_text`, a modal's rows under `#custom_text`, the
 * only string each collection has. The icon path is never set, so vanilla's own
 * button draws no image and nothing has to hide one.
 *
 * Read arbitrary text directly. String operations such as subtraction or
 * formatting can copy it into the engine's 1024-byte stack string. Only
 * compare short, compiler-defined codes in visibility expressions.
 */
export const payloadBindingFor = (collection: string): string =>
  (collection === MODAL_COLLECTION ? '#custom_text' : '#form_button_text');

/** Reads the entry's own string, which is the only thing a form entry carries. */
export const entryText = (name: string, collection: string = FORM_COLLECTION): Binding[] => [
  { ...FORM_DETAILS_BINDING, binding_collection_name: collection },
  {
    binding_name: payloadBindingFor(collection),
    binding_name_override: name,
    binding_type: 'collection',
    binding_collection_name: collection,
  },
];

/** Read the entry's string without taking ownership of a press. */
export const entryValueBinding = (name: string, collection: string): Binding => ({
  binding_name: payloadBindingFor(collection),
  binding_name_override: name,
  binding_type: 'collection',
  binding_collection_name: collection,
});

/** Compare short entry codes in the collection binding. A separate view can
 * leave both alternatives visible until the next UI refresh. */
export const entryGate = (collection: string, address: number, initial: boolean, codes: readonly string[]): Control => {
  const source = payloadBindingFor(collection);
  const terms = codes.map(code => `(${source} = '${code}')`);

  if (terms.length === 0) {
    throw new Error('A form entry gate needs at least one code.');
  }

  return {
    collection_index: address,
    visible: '#visible',
    property_bag: { '#visible': initial },
    bindings: [{
      binding_type: 'collection',
      binding_collection_name: collection,
      binding_name: terms.length === 1 ? terms[0] : `(${terms.join(' or ')})`,
      binding_name_override: '#visible',
      binding_condition: 'always',
    }],
  };
};

/** Read data without putting native controls inside a collection item. */
export const entrySource = (name: string, address: number, initial: string, ctx: Emit): string => {
  const source = `${ctx.ns}_${name}_value`;

  (ctx.rootControls ??= []).push({ [`${source}_host`]: {
    type: 'stack_panel', orientation: 'vertical', size: [0, 0], ...topLeft, collection_name: ctx.collection,
    controls: [{ [source]: { type: 'panel', size: [0, 0], ...topLeft, collection_index: address,
      property_bag: { [ENTRY_PROPERTY]: initial }, bindings: [entryValueBinding(ENTRY_PROPERTY, ctx.collection)],
    } }],
  } });

  return source;
};

/** Selects a press surface or disabled face from its collection's enabled flag. */
export const whenEnabled = (visible: boolean): Binding[] => {
  // Keep the predicate in the collection's context. One extra character prevents
  // a longer payload from matching the off flag after the bounded string copy.
  const match = `(('%.${String(FORM_FLAG_OFF.length + 1)}s' * ${payloadBindingFor(FORM_COLLECTION)}) = '${FORM_FLAG_OFF}')`;

  return [{
    binding_type: 'collection',
    binding_collection_name: FORM_COLLECTION,
    binding_name: visible ? `(not ${match})` : match,
    binding_name_override: '#visible',
    binding_condition: 'always',
  }];
};
