import type { AnimationCommand, JSX } from '@bedrock-core/ui-runtime';
import { ContainerScreenError } from '@bedrock-core/ui-runtime/compile';
import { animationCommandOf } from './animation/attachments';
import type { ReadTextureMetadata } from './animation/aseprite';
import { compileAnimations } from './animation/compile';
import type { ControlIndex } from './control-index';
import type { ButtonMapping, Document } from './jsonui';
import { swapControlName } from './nodes/primitives/swap';
import type { IrNode } from './nodes/utils/types';

export function hasClientBehavior({ props }: JSX.Element): boolean {
  return props.__clientAction !== undefined || props.__animationProps !== undefined
    || props.__animationId !== undefined || props.__animationRoute !== undefined;
}

/** Route a native press to the event chosen by its action compiler. */
export type BindClientPress = (index: ControlIndex, element: JSX.Element, eventId: string) => void;

function acceptsClientPress(node: IrNode | undefined): node is Extract<IrNode, { kind: 'button' | 'swap' }> {
  return (node?.kind === 'button' && node.action === 'client') || (node?.kind === 'swap' && node.passive !== true);
}

export function compileClientBehavior(
  tree: JSX.Element, nodes: ReadonlyMap<JSX.Element, IrNode>, document: Document, readTextureMetadata?: ReadTextureMetadata,
): void {
  if (nodes.size === 0) { return; }

  const animationCommands = new Map<JSX.Element, AnimationCommand>();

  for (const [element, node] of nodes) {
    const action = element.props.__clientAction;

    if (action === undefined) { continue; }

    if (!acceptsClientPress(node)) { throw new ContainerScreenError('Client press actions require a client-side Button, Swap, tab, or disclosure.'); }

    if (typeof action !== 'object' || action === null || !('type' in action)) {
      throw new ContainerScreenError('Client-side onPress requires a client action.');
    }

    switch (action.type) {
      case 'animation':
        animationCommands.set(element, animationCommandOf('command' in action ? action.command : undefined));
        break;
      default:
        throw new ContainerScreenError(`Unsupported client action "${String(action.type)}".`);
    }
  }

  const bindPress: BindClientPress = (index, element, eventId) => {
    const node = nodes.get(element);

    if (!acceptsClientPress(node)) { throw new ContainerScreenError('Animation.press requires a client-side Button, Swap, tab, or disclosure.'); }

    const nativeName = node.kind === 'swap' ? swapControlName(document.namespace, node.id) : node.name;

    index.replace(nativeName, (entry) => {
      const [[name, control]] = Object.entries(entry);
      const existing = control.button_mappings ?? [];

      if (existing.some(mapping => mapping.to_button_id === eventId)) { return entry; }

      // Keep the toggle's own selection mapping and any other listeners on the press.
      const passThrough = existing.length > 0 ? { consume_event: false } : {};
      const mappings: ButtonMapping[] = [
        { from_button_id: 'button.menu_select', to_button_id: eventId, mapping_type: 'pressed', ...passThrough },
        { from_button_id: 'button.menu_ok', to_button_id: eventId, mapping_type: 'focused', ...passThrough },
      ];

      return { [name]: { ...control, button_mappings: [...mappings, ...existing] } };
    });
  };

  compileAnimations(tree, nodes, document, animationCommands, bindPress, readTextureMetadata);
}
