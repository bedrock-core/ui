import type { AnimationTrigger, JSX } from '@bedrock-core/ui-runtime';
import type { ControlIndex } from '../control-index';
import { FULL, topLeft } from '../faces';
import { nativeSliderValueBindings } from '../hosts/form/slider-value';
import type { Binding, Control, ControlEntry, Document } from '../jsonui';
import { swapControlName } from '../nodes/primitives/swap';
import type { IrNode } from '../nodes/utils/types';
import { targetOf, type AnimationAttachments } from './attachments';
import { controlOf, zero } from './targets';
import { animationError } from './timeline';

export const binding = (source_property_name: string, target_property_name: string, source_control_name?: string): Binding => ({
  binding_type: 'view', source_property_name, target_property_name, binding_condition: 'always',
  ...source_control_name === undefined ? {} : { source_control_name },
});

export interface Signal { readonly name: string; readonly initial: boolean }

interface SignalSources {
  readonly document: Document;
  readonly screen: Control;
  readonly prefix: string;
  readonly attachments: AnimationAttachments;
  readonly nodes: ReadonlyMap<JSX.Element, IrNode>;
  readonly index: ControlIndex;
}

type StateTrigger = Exclude<AnimationTrigger, { kind: 'mount' | 'press' }>;

/** Connect playback drivers to existing native fields and route selectors. */
export function signalSources({ document, screen, prefix, attachments, nodes, index }: SignalSources): {
  state: (on: StateTrigger) => Signal;
  sliderSource: (node: Extract<IrNode, { kind: 'slider' }>) => string;
} {
  const append = (entry: ControlEntry): void => { (screen.controls ??= []).push(entry); };

  const field = (node: IrNode, transform: (key: string, control: Control) => ControlEntry): void => {
    index.replace(node.name, (entry) => {
      const [key, wrapper] = controlOf(entry);
      const [first] = wrapper.controls ?? [];

      if (first === undefined || wrapper.collection_name !== 'custom_form') { return animationError(`the ${node.kind} must be a native modal field.`); }

      const [name, control] = controlOf(first);

      return { [key]: { ...wrapper, controls: [transform(name, control), ...wrapper.controls!.slice(1)] } };
    });
  };

  const stateSignals = new Map<string, Signal>();

  const state = (on: StateTrigger): Signal => {
    const key = 'target' in on ? `toggle:${on.target}` : `route:${on.route}`;
    const cached = stateSignals.get(key);

    if (cached !== undefined) { return cached; }

    const name = `${prefix}_state_${stateSignals.size}`;
    let result: Signal;

    if ('target' in on) {
      const { node, element } = targetOf(attachments.inputs, nodes, on.target);

      if (node.kind === 'swap') {
        const source = swapControlName(document.namespace, node.id);
        let initial = false;

        index.replace(source, (entry) => {
          const [, control] = controlOf(entry);
          const selected = control.toggle_group_default_selected;

          initial = control.toggle_default_state === true || (selected !== undefined && control.toggle_group_forced_index === selected);

          return entry;
        });
        result = { name: source, initial };
      } else if (node.kind === 'toggle') {
        field(node, (key, control) => ({ [`${name}@${key.split('@')[1]}`]: control }));
        result = { name, initial: element.nativeArgs?.defaultValue === true };
      } else {
        return animationError(`${on.target} must be a modal Toggle, Swap, Tabs.Tab, or Disclosure.`);
      }
    } else {
      const routes = attachments.routes.get(on.route) ?? [];

      if (routes.length === 0) { return animationError(`no resident route named ${on.route} in this scope.`); }

      const controls = routes.map((element, i): Signal => {
        const node = nodes.get(element);

        if (node === undefined) { return animationError(`route ${on.route} has no native selector.`); }

        let initial = false;
        const source = `${name}_${i}`;

        index.replace(node.name, (entry) => {
          const [, control] = controlOf(entry);
          const { '#visible': visible, ...properties } = control.property_bag ?? {};
          const bindings = control.bindings ?? [];

          if (!bindings.some(item => item.target_property_name === '#visible')) { return animationError(`route ${on.route} is missing a selection binding.`); }

          initial = visible === true;
          append({ [source]: { type: 'panel', ...topLeft, size: zero, offset: zero,
            property_bag: { ...properties, '#active': initial },
            bindings: bindings.map(item => item.target_property_name === '#visible' ? { ...item, target_property_name: '#active' } : item),
          } });

          return entry;
        });

        return { name: source, initial };
      });
      const inputs = controls.map((_, i) => `#route_${i}`);

      result = { name, initial: controls.some(source => source.initial) };
      append({ [name]: { type: 'panel', ...topLeft, size: zero, offset: zero,
        property_bag: { '#toggle_state': result.initial, ...Object.fromEntries(inputs.map((input, i) => [input, controls[i].initial])) },
        bindings: [...controls.map((source, i) => binding('#active', inputs[i], source.name)),
          binding(`(${inputs.join(' or ')})`, '#toggle_state')],
      } });
    }

    stateSignals.set(key, result);

    return result;
  };

  const sliderSources = new Map<IrNode, string>();

  const sliderSource = (node: Extract<IrNode, { kind: 'slider' }>): string => {
    const existing = sliderSources.get(node);

    if (existing !== undefined) { return existing; }

    const name = `${prefix}_slider_${node.address}`;
    const definition = `${prefix}_slider_value_${node.address}`;

    field(node, (key, control) => {
      const caption = control.$value_content ?? 'core_ui_form_components.slider_value';

      document[definition] = { type: 'panel', ...topLeft, size: FULL, controls: [
        { [`caption@${String(caption)}`]: {} },
        { [name]: { type: 'label', ...topLeft, size: zero, text: '', localize: false,
          property_bag: { '#raw': '', '#native': node.value },
          bindings: nativeSliderValueBindings(),
        } },
      ] };

      return { [key]: { ...control, $value_content: `${document.namespace}.${definition}` } };
    });
    sliderSources.set(node, name);

    return name;
  };

  return { state, sliderSource };
}
