import { Buffer } from 'node:buffer';
import { FORM_COLLECTION, transitionTag } from '@bedrock-core/ui-runtime/compile';
import type { ButtonMapping, Control, ControlEntry } from './jsonui';

export const animationPressEvent = (namespace: string, id: string): string => `button.${namespace}_animation_press_${id}`;

/** Leave focus, the collection index and submission on the native button. */
export interface PressSignal { event: string; row?: number; reset?: string; clear?: string }

function observerButton(event: string, mapping: 'pressed' | 'global' = 'pressed'): Control {
  return {
    type: 'button', size: ['100%', '100%'], layer: 4, consume_event: false, focus_enabled: false,
    button_mappings: [{ from_button_id: 'button.menu_select', to_button_id: event, mapping_type: mapping, consume_event: false }],
  };
}

export function rowPrefix(prefix: string): string {
  return `(('%.${Buffer.byteLength(prefix)}s' * #form_button_text) = '${prefix}')`;
}

export function pressObservers(signals: readonly PressSignal[], listTags?: readonly string[]): ControlEntry[] {
  return signals.map(({ event, row, clear }, index) => {
    const observer = observerButton(event);

    // A child hears the press before its parent, so what an earlier press armed is cleared first.
    if (clear !== undefined) { observer.controls = [{ clear: observerButton(clear) }]; }

    if (row !== undefined && listTags !== undefined) {
      const action = transitionTag(row);
      const matches = listTags.map(tag => rowPrefix(tag + action));

      observer.visible = '#visible';
      observer.property_bag = { '#visible': false };
      observer.bindings = [{
        binding_type: 'collection', binding_collection_name: FORM_COLLECTION, binding_condition: 'always',
        binding_name: matches.length === 1 ? matches[0] : '(' + matches.join(' or ') + ')', binding_name_override: '#visible',
      }];
    }

    return { [index === 0 ? 'press_observer' : 'press_observer_' + index]: observer };
  });
}

/** Only the held face can hear the release. Its inner listener resets the tracks before playback. */
function transitionInput(play: string, reset: string): ControlEntry {
  const listener = observerButton(play, 'global');

  listener.controls = [{ reset: observerButton(reset, 'global') }];

  return { transition_input: {
    ...observerButton('button.core_transition_hold'),
    default_control: 'rest', hover_control: 'hover', pressed_control: 'pressed',
    controls: [
      { rest: { type: 'panel' } },
      { hover: { type: 'panel' } },
      { pressed: { type: 'panel', size: ['100%', '100%'], controls: [{ play: listener }] } },
    ],
  } };
}

export function withPressEvent(control: Control, eventId: string, reset?: string): Control {
  const existing = control.button_mappings ?? [];

  if (existing.some(mapping => mapping.to_button_id === eventId)) { return control; }

  const passThrough = existing.length > 0 ? { consume_event: false } : {};
  const mappings: ButtonMapping[] = [
    { from_button_id: 'button.menu_ok', to_button_id: eventId, mapping_type: 'focused', ...passThrough },
    ...existing,
  ];

  if (reset !== undefined) {
    return { ...control, button_mappings: mappings, controls: [...control.controls ?? [], transitionInput(eventId, reset)] };
  }

  mappings.unshift({ from_button_id: 'button.menu_select', to_button_id: eventId, mapping_type: 'pressed', ...passThrough });

  return { ...control, button_mappings: mappings };
}
