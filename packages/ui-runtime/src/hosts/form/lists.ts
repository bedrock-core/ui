import { buttonCell } from '../../components/Button';
import { IMAGE_TYPE } from '../../components/Image';
import { FACTORY_LIST_TYPE } from '../../components/List';
import { PANEL_TYPE } from '../../components/Panel';
import { SWAP_SLOT_TYPE } from '../../components/Swap';
import { isTextElementType } from '../../components/Text';
import { childElements, concreteRoots } from '../../core/guards';
import { ContainerScreenError } from '../../core/types';
import type { JSX } from '../../jsx';

export interface FactoryRow {
  root: JSX.Element;
  label?: JSX.Element;
  icon?: JSX.Element;
  press?: JSX.Element;
  indicator?: JSX.Element;
  shape: string;
}

// List tags start with a hex colour. A leading reset distinguishes rows with
// a visible indicator without changing the displayed label or its formatting.
export const indicatorTag = (tag: string): string => '§r' + tag;

interface FactoryList {
  tag: string;
  rows: FactoryRow[];
}

const lists = new WeakMap<JSX.Element, FactoryList[]>();
const byHost = new WeakMap<JSX.Element, FactoryList>();

export const formLists = (tree: JSX.Element): readonly FactoryList[] => lists.get(tree) ?? [];
export const factoryList = (element: JSX.Element): FactoryList | undefined => byHost.get(element);

function readRow(root: JSX.Element): FactoryRow {
  const row: FactoryRow = { root, shape: '' };

  function visit(node: JSX.Element, insideButton = false): void {
    const { type, props } = node;

    // The factory repeats one native input and its event name for every row.
    if (typeof props.__animationId === 'string') { row.shape += '[' + props.__animationId + ']'; }

    if (props.__transition !== undefined) { row.shape += '~'; }

    if (type === SWAP_SLOT_TYPE) {
      if (insideButton) { throw new ContainerScreenError('Place a client toggle beside the List button so it has its own press area.'); }

      row.shape += 's';

      return;
    }

    if (type === FACTORY_LIST_TYPE || props.__clientText || props.__clientTexture) {
      throw new ContainerScreenError('A runtime List row cannot nest lists or carry additional live fields.');
    }

    if (props.liveVisible) {
      if (row.indicator || type !== PANEL_TYPE || childElements(props.children).length || !props.background) {
        throw new ContainerScreenError('A runtime List row supports one liveVisible background Panel without children.');
      }

      row.indicator = node;
      row.shape += 'v';
    }

    if (buttonCell(node)) {
      if (row.press || props.__hug || props.__hitSlop || props.enabled === false) {
        throw new ContainerScreenError('A runtime List row supports one fixed-size BP button. Use a client toggle for local actions.');
      }

      row.press = node;
      row.shape += 'b';
    } else if (isTextElementType(type)) {
      if (row.label) { throw new ContainerScreenError('A runtime List row has one text field. Combine the item label into one Text.'); }

      row.label = node;
      row.shape += 't';
    } else if (type === IMAGE_TYPE) {
      if (row.icon) { throw new ContainerScreenError('A runtime List row has one icon field.'); }

      row.icon = node;
      row.shape += 'i';
    } else if (type === PANEL_TYPE) {
      row.shape += 'p';
    } else {
      throw new ContainerScreenError('Unsupported runtime List row control: ' + String(type));
    }

    for (const child of childElements(props.children).flatMap(concreteRoots)) { visit(child, insideButton || row.press === node); }

    row.shape += ')';
  }

  visit(root);

  return row;
}

// Keep the variable part out of fixed-address walks, including probe ordinals.
// Each tag consists of invisible formatting codes followed by a style reset.
export function separateFormLists(tree: JSX.Element, hosts: JSX.Element[]): void {
  if (!hosts.length) { return; }

  lists.set(tree, hosts.map((host, index) => {
    const tag = Array.from(index.toString(16), digit => '§' + digit).join('') + '§r';
    const rows = childElements(host.props.children).map((child) => {
      const roots = concreteRoots(child);

      if (roots.length !== 1) { throw new ContainerScreenError('A runtime List row must have exactly one root.'); }

      return readRow(roots[0]);
    });
    const list = { tag, rows };

    byHost.set(host, list);
    host.props.children = [];

    return list;
  }));
}
