/**
 * The JSON UI shapes this compiler emits.
 *
 * Mojang publishes a `UiElement` type in `@minecraft/bedrock-schemas`
 * (`types/rp/ui`), but it is a partial: the enums are declared with no members,
 * and six properties vanilla relies on are missing entirely. Rather than depend
 * on a type that cannot describe our own output, the emitter declares the subset
 * it actually writes, and marks which half of it Mojang documents.
 */

import { AnimationEasing } from '@bedrock-core/ui-runtime';

/** Documented by Mojang. Values come from `forms/ui/ui_element.form.json`. */
export type ControlType
  = | 'panel'
    | 'stack_panel'
    | 'image'
    | 'label'
    | 'button'
    | 'toggle'
    | 'slider'
    | 'slider_box'
    | 'edit_box'
    | 'grid'
    | 'scroll_view'
    | 'scroll_track'
    | 'scrollbar_box'
    | 'dropdown'
    | 'input_panel'
    // A panel whose children the ENGINE builds, one per entry of the collection
    // it names — with `control_ids` choosing the definition by the entry's own
    // type. The only way a control can exist exactly when its row does.
    | 'collection_panel'
    | 'screen'
    | 'custom';

/** Documented by Mojang. */
export type Anchor
  = | 'top_left'
    | 'top_middle'
    | 'top_right'
    | 'left_middle'
    | 'center'
    | 'right_middle'
    | 'bottom_left'
    | 'bottom_middle'
    | 'bottom_right';

/** Documented by Mojang. */
export type BindingType = 'global' | 'collection' | 'collection_details' | 'view' | 'none';

/** Documented by Mojang. */
export type BindingCondition
  = | 'always'
    | 'visible'
    | 'once'
    | 'always_when_visible'
    | 'visibility_changed';

/** Documented by Mojang. `small` is the base the form render pack scales from. */
export type FontSize = 'small' | 'normal' | 'large' | 'extra_large';

/** A size or offset component: pixels, or a string form such as `"100%"`. */
export type Measure = number | string;

export type AnimationReference = `@${string}`;

/**
 * One input route. `from_button_id` may be absent: vanilla's slot prototype
 * ends with self-routed entries (`shape_drawing`, `container_slot_hovered`)
 * that name only a target.
 */
export interface ButtonMapping {
  from_button_id?: string;
  to_button_id: string;
  mapping_type: 'global' | 'pressed' | 'double_pressed' | 'focused';
  consume_event?: boolean;
  /** Undocumented by Mojang. An expression; the mapping is dropped when true. */
  ignored?: string;
}

export interface Binding {
  binding_type?: BindingType;
  binding_name?: string;
  binding_name_override?: string;
  binding_collection_name?: string;
  binding_condition?: BindingCondition;
  /** Undocumented by Mojang. Reads a property off a sibling control by name. */
  source_control_name?: string;
  resolve_sibling_scope?: boolean;
  source_property_name?: string;
  target_property_name?: string;
}

/**
 * One control. Inline children are `{ name: Control }`; references to another
 * definition are `{ 'name@namespace.def': Control }` — the same map either way,
 * which is why `controls` is a list of single-entry records.
 */
export interface Control {
  type?: ControlType;
  /** Named animations are declared beside ordinary control definitions. */
  anim_type?: 'alpha' | 'offset' | 'size' | 'color' | 'uv' | 'clip' | 'flip_book' | 'aseprite_flip_book' | 'wait';
  duration?: number | '$transition_time_pop' | '$transition_time_push';
  anims?: AnimationReference[];
  end_event?: string;
  easing?: AnimationEasing;
  from?: number | [Measure, Measure] | [number, number, number];
  to?: number | [Measure, Measure] | [number, number, number];
  next?: AnimationReference;
  play_event?: string;
  reset_event?: string;
  resettable?: boolean;
  reversible?: boolean;
  animation_reset_name?: string;
  initial_uv?: [number, number];
  frame_count?: number;
  frame_step?: number;
  fps?: number;
  clip_ratio?: number | AnimationReference;
  clip_direction?: 'left' | 'right' | 'up' | 'down';
  /** Drops the control at load time when the expression holds, e.g. `(not $desktop_screen)`. */
  ignored?: string | boolean;
  /** Conditional variable sets, each applied when its `requires` expression holds. */
  variables?: Record<string, unknown>[];
  close_on_player_hurt?: string | boolean;
  use_custom_pocket_toast?: string | boolean;
  size?: [Measure, Measure] | AnimationReference;
  min_size?: [Measure, Measure];
  max_size?: [Measure, Measure];
  offset?: [Measure, Measure] | AnimationReference;
  anchor_from?: Anchor;
  anchor_to?: Anchor;
  layer?: number;
  /**
   * Documented. A literal `false` hides a control outright — the emitted form
   * for anything the author hid, since a control is visible unless told
   * otherwise. A bound `#property` name is the other form, for a control whose
   * visibility a binding decides: a screen gate, a state face.
   */
  visible?: boolean | string;
  /**
   * Documented. A disabled button draws its `locked_control` and refuses the
   * press itself, so a screen that can turn a button off needs nothing else.
   * Takes a bound `#property` name as well as a literal.
   */
  enabled?: string | boolean;
  orientation?: 'horizontal' | 'vertical';
  controls?: ControlEntry[];
  bindings?: Binding[];
  alpha?: number | AnimationReference;
  propagate_alpha?: boolean;
  disable_anim_fast_forward?: boolean;
  clips_children?: boolean;
  allow_clipping?: boolean;

  /* label */
  text?: string;
  color?: [number, number, number] | [number, number, number, number] | AnimationReference | '#color';
  shadow?: boolean;
  /** Undocumented by Mojang. Labels localize by default; literals need this off. */
  localize?: boolean;
  /** Documented. A font alias such as `default` or `MinecraftTen`. */
  font_type?: string;
  font_size?: FontSize;
  /** Documented. Multiplies `font_size`; the form render pack draws every label this way. */
  font_scale_factor?: number;

  /* image */
  texture?: string;
  uv?: [number, number] | AnimationReference;
  uv_size?: [number, number];
  bilinear?: boolean;
  /** Documented. Images preserve their texture's aspect ratio unless this is off. */
  keep_ratio?: boolean;

  /* custom renderers */
  /** Documented. Which engine renderer a `custom` control draws with. */
  renderer?: string;
  /** Documented. Initial values of the properties a renderer reads. */
  property_bag?: Record<string, unknown>;

  /* collections */
  collection_name?: string;
  /**
   * What the ENGINE builds a collection's children from, on a
   * `collection_panel`. `control_ids` maps an entry's own TYPE to the
   * definition built for it, so a cell exists exactly when an entry of that
   * type does — which is the only way to hold a control that validates itself
   * against the entry behind it.
   */
  factory?: { name: string; control_name?: string; control_ids?: Record<string, string>; factory_variables?: string[] };
  /**
   * Undocumented by Mojang. Accepted ONLY on a direct child of a control that
   * declares `collection_name`; anywhere else the engine rejects it outright.
   */
  collection_index?: number | string;
  /** Documented. Columns and rows of a `grid`. */
  grid_dimensions?: [number, number];
  /** Documented. The definition a `grid` instantiates per cell. */
  grid_item_template?: string;

  /* buttons */
  /**
   * Documented. Name of the child drawn while the pointer is over the button,
   * and while it is held. A container slot IS a button, which is what lets a
   * compiled screen give one real hover and pressed states without the item
   * behind it being visible at all.
   */
  hover_control?: string;
  pressed_control?: string;
  default_control?: string;
  /** Documented. Drawn instead of `default_control` while the button is disabled. */
  locked_control?: string;
  /** Documented. Where a label draws inside its own box. */
  text_alignment?: 'left' | 'center' | 'right';
  /** Documented. A control with this off takes no focus, so it cannot be interacted with. */
  focus_enabled?: boolean;
  consume_event?: boolean;
  /** Documented. The sound a button plays when pressed. */
  sound_name?: string;
  sound_volume?: number;
  sound_pitch?: number;
  /**
   * Documented. Routes input on this control to engine actions. A derived
   * control's array REPLACES its base's, which is what lets a button slot
   * reroute every item-moving action of vanilla's slot wholesale.
   */
  button_mappings?: ButtonMapping[];

  /* custom renderers */
  /** Undocumented by Mojang. The paper doll faces the pointer unless this spins it. */
  rotation?: 'auto';
  /** Undocumented. The paper doll draws the equipped skin when false. */
  use_selected_skin?: boolean;

  /* toggles */
  /**
   * Documented. A toggle draws the ONE child its current state names and
   * nothing else of its own, so a state left undefined is a control that
   * vanishes the moment it enters that state. Define all eight.
   */
  checked_control?: string;
  unchecked_control?: string;
  checked_hover_control?: string;
  unchecked_hover_control?: string;
  checked_locked_control?: string;
  unchecked_locked_control?: string;
  checked_locked_hover_control?: string;
  unchecked_locked_hover_control?: string;
  /** Documented. Toggles sharing a name form one group; `radio` makes it exclusive. */
  toggle_name?: string;
  radio_toggle_group?: boolean;
  toggle_default_state?: boolean;
  /** Documented. This toggle's index within its radio group, and the group's initial pick. */
  toggle_group_forced_index?: number;
  toggle_group_default_selected?: number;
  toggle_grid_collection_name?: string;
  enable_directional_toggling?: boolean;
  /**
   * Documented. Without these a toggle DRAWS but never takes a press — the
   * other half of what S4 got wrong on its first round.
   */
  toggle_on_button?: string;
  toggle_off_button?: string;

  /* dropdown */
  /** Documented. The collection the dropdown's options fill, and the controls it opens into. */
  dropdown_name?: string;
  dropdown_content_control?: string;
  dropdown_area?: string;

  /* focus */
  focus_magnet_enabled?: boolean;
  gamepad_cursor?: boolean;
  focus_wrap_enabled?: boolean;
  default_focus_precedence?: number;

  /** Pack-defined variables. Legal in ordinary properties, never in a binding. */
  [variable: `$${string}`]: unknown;
}

export type ControlEntry = Record<string, Control>;

/**
 * One edit to a definition another file owns. Documented by Mojang: a file
 * naming an existing definition with `modifications` instead of a body edits
 * it in place, and edits from several files stack — which is how packs built
 * apart can all add to the same definition.
 */
export interface Modification {
  array_name: 'controls' | 'bindings' | 'button_mappings' | 'variables';
  operation: 'insert_front' | 'insert_back' | 'insert_after' | 'insert_before' | 'remove';
  value?: ControlEntry[] | Binding[] | ButtonMapping[];
  control_name?: string;
}

export interface Modified {
  modifications: Modification[];
}

export interface Document {
  namespace: string;
  [definition: string]: Control | Modified | string;
}
