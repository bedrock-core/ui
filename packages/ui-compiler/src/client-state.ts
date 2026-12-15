import type { FlexSize, FlexStyle } from '@bedrock-core/flexbox';
import type { JSX } from '@bedrock-core/ui-runtime';
import type { ClientChoice, ClientState } from '@bedrock-core/ui-runtime/compile';
import { childElements, concreteRoots, factoryList } from '@bedrock-core/ui-runtime/compile';
import { ControlIndex } from './control-index';
import type { ClientSource, PreparedValues } from './client-values';
import type { Binding, Control, ControlEntry, Document } from './jsonui';
import { percent } from './nativeLayout';
import { swapControlName } from './nodes/primitives/swap';
import type { IrNode } from './nodes/utils/types';

type Axis = 'width' | 'height';
type Owner = (choice: ClientChoice<unknown>) => ClientSource;

const styleOf = ({ props }: JSX.Element): FlexStyle =>
  typeof props.__layout === 'object' && props.__layout !== null ? props.__layout : {};
const view = (source: ClientSource, on: boolean): Binding => ({
  binding_type: 'view', source_control_name: source.name,
  source_property_name: on ? source.property : `(not ${source.property})`, target_property_name: '#visible',
});

/** Leave exactly the unselected part of the slot on each side of its mounted content. */
function spacers(axis: Axis, choice: ClientChoice<FlexSize>, share: number, source: ClientSource, side: 'before' | 'after'): ControlEntry[] {
  if (share === 0) { return []; }

  const entries: ControlEntry[] = [];

  for (const on of [true, false]) {
    const value = on ? choice.on : choice.off;
    const amount = typeof value === 'number' ? value : Number.parseFloat(value);

    if (!Number.isFinite(amount) || amount < 0 || (typeof value === 'string' && (!percent(value) || amount > 100))) {
      throw new Error('A client-sized panel requires nonnegative pixels or a percentage up to 100%.');
    }

    const remaining = typeof value === 'number' ? `${100 * share}% - ${amount * share}px` : `${(100 - amount) * share}%`;

    if (remaining === '0%') { continue; }

    entries.push({ [side + (on ? '_on' : '_off')]: {
      type: 'panel', min_size: [0, 0], size: axis === 'width' ? [remaining, '100%'] : ['100%', remaining],
      visible: choice.state.initial === on, bindings: [view(source, on)],
    } });
  }

  return entries;
}

function resize(content: Control, axis: Axis, choices: ClientChoice<FlexSize>[], leading: number, owner: Owner): Control {
  const horizontal = axis === 'width';
  const space = (share: number, side: 'before' | 'after'): ControlEntry[] => choices.flatMap((choice, i) =>
    spacers(axis, choice, share, owner(choice), side).map((entry) => {
      const [[key, control]] = Object.entries(entry);

      return { [key + i]: control };
    }));

  return {
    type: 'stack_panel', orientation: horizontal ? 'horizontal' : 'vertical', size: ['100%', '100%'],
    controls: [
      ...space(leading, 'before'),
      { surface: { ...content, size: horizontal ? ['fill', '100%'] : ['100%', 'fill'] } },
      ...space(1 - leading, 'after'),
    ],
  };
}

/** The child's flex alignment determines where the free space goes. */
function leadingShare(axis: Axis, parent: FlexStyle, style: FlexStyle): number {
  if (style.position === 'absolute') {
    return axis === 'width'
      ? Number(style.right !== undefined && style.left === undefined)
      : Number(style.bottom !== undefined && style.top === undefined);
  }

  const row = parent.flexDirection?.startsWith('row') === true;
  const main = (axis === 'width') === row;
  const align = main ? parent.justifyContent : style.alignSelf && style.alignSelf !== 'auto' ? style.alignSelf : parent.alignItems;
  const share = align === 'center' || align === 'space-evenly' || align === 'space-around' ? 0.5 : Number(align === 'flex-end');

  return main && parent.flexDirection?.endsWith('reverse') === true ? 1 - share : share;
}

export function compileClientState(tree: JSX.Element, nodes: ReadonlyMap<JSX.Element, IrNode>, document: Document, { conditions, layouts }: PreparedValues): void {
  const owners = new Map<ClientState, string>();

  for (const [element, node] of nodes) {
    const state = element.props.__clientState;

    if (state !== undefined && node.kind === 'swap') {
      owners.set(state, swapControlName(document.namespace, node.id));
    }
  }

  if (layouts.size === 0) { return; }

  const owner: Owner = (choice) => {
    const option = conditions.get(choice.state);

    if (option) { return option; }

    const name = owners.get(choice.state);

    if (name === undefined) { throw new Error('A client state choice requires an owning Swap in the same screen.'); }

    return { name, property: '#toggle_state' };
  };

  const index = new ControlIndex(document);

  const sizes = (value: NonNullable<JSX.Props['__clientWidth']>): ClientChoice<FlexSize>[] => {
    if ('state' in value) { return [value]; }

    return [...conditions.keys()].flatMap((test) => {
      if (test.source?.state !== value) { return []; }

      const dimension = test.source.value;

      if (typeof dimension !== 'number' && !percent(dimension)) { throw new Error('A client dimension must be pixels or a percentage.'); }

      return [test.select(dimension, '100%')];
    });
  };

  const visit = (element: JSX.Element, parent: FlexStyle, inFlow: number): void => {
    const style = styleOf(element);
    const template = factoryList(element)?.rows[0];
    const children = template ? [template.root] : childElements(element.props.children).flatMap(concreteRoots);
    const count = children.filter(child => styleOf(child).position !== 'absolute').length;

    for (const child of children) { visit(child, style, count); }

    const variants = layouts.get(element);

    if (variants === undefined) { return; }

    const { __clientWidth: width, __clientHeight: height, __clientVisible: visible } = element.props;
    const main = parent.flexDirection?.startsWith('row') === true ? width : height;

    if (main && style.position !== 'absolute' && inFlow > 1) {
      throw new Error('A panel that resizes along the flex direction needs its own layout slot. Its siblings would require a new flex solve.');
    }

    const applyLayout = (entry: ControlEntry): ControlEntry => {
      const [[key, control]] = Object.entries(entry);
      let result = control;

      if (width || height) {
        const { size, offset, anchor_from, anchor_to, layer, ...body } = control;
        let surface: Control = { ...body, clips_children: true };

        if (height) { surface = resize(surface, 'height', sizes(height), leadingShare('height', parent, style), owner); }

        if (width) { surface = resize(surface, 'width', sizes(width), leadingShare('width', parent, style), owner); }

        result = { ...surface, size, offset, anchor_from, anchor_to, layer };
      }

      if (visible) {
        const source = owner(visible);

        result = { ...result, visible: visible.state.initial ? visible.on : visible.off,
          ...visible.on === visible.off ? {} : { bindings: [...result.bindings ?? [], view(source, visible.on)] } };
      }

      return { [key]: result };
    };

    for (const node of variants) { index.replace(node.name === 'root' ? 'screen' : node.name, applyLayout); }
  };

  visit(tree, {}, 1);
}
