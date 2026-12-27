import type { AnimationCommand, JSX } from '@bedrock-core/ui-runtime';
import type { PreparedValues } from './client-values';
import { ContainerScreenError, FORM_COLLECTION } from '@bedrock-core/ui-runtime/compile';
import { animationCommandOf, attachmentsOf, targetOf } from './animation/attachments';
import type { ReadTextureMetadata } from './animation/aseprite';
import { compileAnimations } from './animation/compile';
import type { IrDocument } from './ir';
import type { Document } from './jsonui';
import { animationPressEvent, type PressSignal } from './client-press';
import { staySignals, transitionSignals, type TransitionPlan } from './animation/transitions';
import { swapControlName } from './nodes/primitives/swap';
import type { IrNode } from './nodes/utils/types';
import { compileReadingPages } from './reading-pages';
import { compileClientState } from './client-state';

export function hasClientBehavior({ props, type }: JSX.Element): boolean {
  return props.__clientText !== undefined || props.__clientColor !== undefined || props.__clientTexture !== undefined
    || props.__clientRoute !== undefined || props.__clientRoutePage !== undefined || props.__clientState !== undefined || props.__clientVisible !== undefined
    || props.__clientWidth !== undefined || props.__clientHeight !== undefined || (type === 'swap-slot' && typeof props.id === 'string')
    || props.__readingKind !== undefined || props.__clientAction !== undefined || props.__animationProps !== undefined
    || props.__animationId !== undefined || props.__animationRoute !== undefined || props.__transition !== undefined;
}

function acceptsClientPress(node: IrNode | undefined): node is Extract<IrNode, { kind: 'button' | 'swap' }> {
  return (node?.kind === 'button' && node.action === 'client') || (node?.kind === 'swap' && node.passive !== true);
}

/** Resolve press owners before the host shares mechanisms between identical buttons. */
export function prepareClientBehavior(
  tree: JSX.Element, nodes: ReadonlyMap<JSX.Element, IrNode>, ir: IrDocument,
  values: PreparedValues, readTextureMetadata?: ReadTextureMetadata, transitions?: TransitionPlan,
): ((document: Document) => void) | undefined {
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

  const attachments = attachmentsOf(tree, animationCommands);
  const nativePresses = new Map<string, PressSignal[]>();
  const observed = new Set<string>();

  for (const { playback } of attachments.clips.values()) {
    if ('from' in playback) { continue; }

    for (const trigger of [playback.on, playback.resetOn]) {
      if (trigger?.kind === 'press') { observed.add(trigger.target); }
    }
  }

  for (const [id, element] of attachments.inputs) {
    const node = nodes.get(element);

    if (node?.kind === 'button' && node.action === 'client' && !animationCommands.has(element)) { observed.add(id); }
  }

  const observe = (node: IrNode, event: string, transition: boolean): void => {
    const signals = transition ? transitionSignals(transitions, event, acceptsClientPress(node), node.kind === 'button' && !!node.collection) : [{ event }];

    if (!signals.length) { return; }

    if (node.kind === 'button' && node.action !== 'client' && (node.action !== undefined || ir.collection === FORM_COLLECTION)) {
      (node.pressEvents ??= []).push(...signals);
    } else if (acceptsClientPress(node)) {
      const name = node.kind === 'swap' ? swapControlName(ir.namespace, node.id) : node.name;

      nativePresses.set(name, [...nativePresses.get(name) ?? [], ...signals]);
    } else {
      throw new ContainerScreenError('Animation.press requires an action form button or a client-side Button, Swap, tab, or disclosure.');
    }
  };

  // A contextual link has one authored identity and mutually exclusive hitboxes.
  const connect = (element: JSX.Element, node: IrNode, event: string, transition: boolean): void => {
    const observeInput = (input: IrNode): void => {
      if (input.kind === 'panel') { input.children.forEach(observeInput); } else { observe(input, event, transition); }
    };

    if (node.kind === 'swap' && node.passive && node.inputs) {
      node.inputs.forEach(observeInput);
    } else if (element.props.__animationInputs === true) {
      observeInput(node);
    } else { observe(node, event, transition); }
  };

  for (const id of observed) {
    const { node, element } = targetOf(attachments.inputs, nodes, id);

    connect(element, node, animationPressEvent(ir.namespace, id), false);
  }

  for (const [element, node] of nodes) {
    if (element.props.__transition !== undefined) { connect(element, node, element.props.__transition, true); }
  }

  if (transitions?.config.exit?.kind === 'slide') {
    for (const [element, node] of nodes) {
      const leaves = node.kind === 'button' && node.action !== 'client' && node.action !== 'close' && node.action !== 'dismiss'
        && (node.action !== undefined || ir.collection === FORM_COLLECTION);

      if (leaves && element.props.__transition === undefined && !node.pressEvents?.length) { node.pressEvents = staySignals(transitions); }
    }
  }

  return (document) => {
    compileAnimations(attachments, nodes, document, nativePresses, readTextureMetadata);
    compileClientState(tree, nodes, document, values);
    compileReadingPages(nodes, document, values.routeValues);
  };
}
