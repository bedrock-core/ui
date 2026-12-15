import { IDENTITY } from '@bedrock-core/ui-runtime/compile';
import { topLeft } from '../../faces';
import { entryControl } from '../../nodes/utils/shared';
import type { Binding, ButtonMapping, Control, ControlEntry } from '../../jsonui';

/**
 * Symbolic names for the compiler's container templates. Pack linking resolves
 * these references into the addon's helper namespace.
 */
export const CHEST = 'core_ui_chest';

/** The variable a slot host passes to its child. An ordinary property, so legal. */
export const SLOT_VAR = '$slot';

/** Which cell definition a slot host instantiates: an item, or a button face. */
export const CELL_VAR = '$cell';

/**
 * Vanilla's `common.container_slot_button_prototype` routes, verbatim.
 *
 * A derived control's `button_mappings` REPLACES its base's rather than
 * merging, so any slot that changes one route has to restate the whole table.
 * This is the table, and the variants are derived from it rather than typed
 * twice.
 *
 * The last two have no source: they are self-routed, and the engine needs them
 * for pointer hover and touch shape-drawing.
 */
const PROTOTYPE_MAPPINGS: readonly ButtonMapping[] = [
  { from_button_id: 'button.menu_select', to_button_id: 'button.container_take_all_place_all', mapping_type: 'pressed' },
  { from_button_id: 'button.menu_ok', to_button_id: 'button.container_take_all_place_all', mapping_type: 'pressed' },
  { from_button_id: 'button.controller_back', to_button_id: 'button.container_take_all_place_all', mapping_type: 'pressed', ignored: '(not $is_ps4)' },
  { from_button_id: 'button.menu_secondary_select', to_button_id: 'button.container_take_half_place_one', mapping_type: 'pressed' },
  { from_button_id: 'button.controller_select', to_button_id: 'button.container_take_half_place_one', mapping_type: 'pressed' },
  { from_button_id: 'button.menu_auto_place', to_button_id: 'button.container_auto_place', mapping_type: 'pressed' },
  { from_button_id: 'button.controller_secondary_select', to_button_id: 'button.container_auto_place', mapping_type: 'pressed' },
  { from_button_id: 'button.menu_inventory_drop', to_button_id: 'button.drop_one', mapping_type: 'pressed' },
  { from_button_id: 'button.menu_inventory_drop_all', to_button_id: 'button.drop_all', mapping_type: 'pressed' },
  { from_button_id: 'button.menu_select', to_button_id: 'button.coalesce_stack', mapping_type: 'double_pressed' },
  { from_button_id: 'button.menu_ok', to_button_id: 'button.coalesce_stack', mapping_type: 'double_pressed' },
  { to_button_id: 'button.shape_drawing', mapping_type: 'pressed' },
  { to_button_id: 'button.container_slot_hovered', mapping_type: 'pressed' },
];

/** Self-routed entries carry no source and are never rewritten. */
const isSelfRouted = (mapping: ButtonMapping): boolean => mapping.from_button_id === undefined;

/**
 * What every mechanism on a chest is made of: a container slot, and the ways
 * to read one.
 *
 * A chest screen carries everything through slots the runtime polls a tick at
 * a time. A press can only reach script as an item move — JSON UI's button
 * mappings produce game actions, and the container transaction is the only one
 * the server sees — and live strings ride a bank item's name. These templates
 * bind those mechanisms into JSON UI.
 *
 * Every number in a binding is a literal on purpose. A `$variable` inside a
 * `source_property_name` is silently dropped in a subtree the engine inserted
 * through `modifications`, which is how every compiled screen is mounted.
 */

/**
 * The cell templates a slot mounts. Linking emits each required shape once.
 */
export const CELL = {
  host: `${CHEST}.slot_host`,
  slot: `${CHEST}.slot`,
  /** Vanilla's container button, extended rather than replaced: the transaction is the point. */
  slotButton: `${CHEST}.slot_button`,
  item: `${CHEST}.cell`,
  lockedSlot: `${CHEST}.locked_slot`,
  outputSlot: `${CHEST}.output_slot`,
  displayStates: `${CHEST}.display_states`,
  empty: `${CHEST}.empty`,
} as const;

/** The static host one live text value mounts, and the per-screen name a channel definition takes. */
export const TEXT_DEF = {
  textHost: `${CHEST}.text_host`,
  text: 'text_channel',
} as const;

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
 * A button slot's routes: every item-moving route drops the transport.
 *
 * A drop never reaches the cursor or the inventory, so nothing of the
 * runtime's is ever drawn under the pointer or in a hotbar, and it works with
 * a full inventory. The item has no icon, so nothing shows on the ground
 * either, and `entityItemDrop` names the player who pressed. Every input
 * drops one — click, right click, shift-click, Q, a tap on touch, a
 * controller press — measured.
 *
 * Shape drawing, the drag that spreads a held stack over several slots, is
 * left off: a button takes no share of a stack, and a drag begun on one while
 * clicks pile up could leave the screen mid-drag — hovering, but taking no
 * click and showing no tooltip until the next press.
 */
export const BUTTON_MAPPINGS: ButtonMapping[] = PROTOTYPE_MAPPINGS
  .filter(mapping => mapping.to_button_id !== 'button.shape_drawing')
  .map(mapping => (isSelfRouted(mapping) ? mapping : { ...mapping, to_button_id: 'button.drop_one' }));

/**
 * Where a button's disabled state is read from: whether its slot holds the
 * GUARD, by its max durability.
 *
 * The runtime keeps a transport in the slot while the button is enabled and
 * the guard while it is not. Each role's item has a max durability of its own,
 * fixed by the item's definition, so that alone tells them apart.
 *
 * Gated on the guard rather than the transport, so a slot that is empty —
 * between a press dropping the transport and the runtime putting it back —
 * still reads enabled. Hiding the press surface there would hide the control
 * the chest screen has focused, and a dangling focus stops the whole screen
 * taking input and showing tooltips — seen in game.
 */
const DISABLED_PROPERTY = `(#btn_identity = ${IDENTITY.guard})`;

/**
 * Reads the slot item's max durability, which the enabled test compares
 * against the guard's. Every control that draws differently by state
 * carries its own copy, since a binding cannot be shared.
 */
const enabledBindings = (collection: string): Binding[] => [
  { binding_type: 'collection_details', binding_collection_name: collection },
  {
    binding_name: '#item_durability_total_amount',
    binding_name_override: '#btn_identity',
    binding_type: 'collection',
    binding_collection_name: collection,
  },
];

/** Visible unless the slot holds the guard, which is what disabled means here. */
export const whenEnabled = (collection: string): Binding[] => [
  ...enabledBindings(collection),
  { binding_type: 'view', source_property_name: `(not ${DISABLED_PROPERTY})`, target_property_name: '#visible' },
];

/** Visible only while it does. */
export const whenDisabled = (collection: string): Binding[] => [
  ...enabledBindings(collection),
  { binding_type: 'view', source_property_name: DISABLED_PROPERTY, target_property_name: '#visible' },
];
