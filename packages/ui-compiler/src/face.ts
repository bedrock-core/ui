/**
 * IR -> the face document: every node drawn as its look, and nothing else.
 *
 * The first of the two passes ([faces and hosts](../../../docs/README.md#faces-and-hosts)).
 * What comes out is complete and drawable on its own — fixed layout baked as
 * literal rects and supported responsive panels left relative to their parent, every look referenced from the addon's shared faces, every
 * socket drawn at rest — and carries no binding that reads a host. The host
 * pass (`fill.ts`) stands each socket's mechanism in afterwards, and may not
 * move anything.
 *
 * Every rule encoded here was measured in game, against a hand-written target
 * that rendered clean. They are not stylistic:
 *
 *  1. EXPLICIT PIXEL SIZES on ordinary solved controls under a host. Supported
 *     responsive panels retain native percentages outside stack layouts.
 *     Percentage children of stack panels resolve unreliably along the stack axis.
 *  2. `keep_ratio: false` on images. An image preserves its texture's aspect
 *     ratio by default, so a stretched image renders narrower than the box the
 *     layout solved for it.
 *  3. `localize: false` on literal text, because labels localize by default.
 *  4. A control name referenced anywhere must resolve, and a name a binding
 *     looks up is found screen-wide, so anything named is named after the
 *     screen too.
 */

import { ContainerScreenError } from '@bedrock-core/ui-runtime/compile';
import { bindClientValue, type prepareClientValues } from './client-values';
import type { IrDocument, PanelNode } from './ir';
import type { Control, ControlEntry, Document } from './jsonui';
import { type FlowPanel, flowPanel, flowPanels } from './flow';
import { childrenOf, collectKind, definitionFor, socketsOf } from './nodes';
import { FULL, over, shownWhileOn, sizeOf, surface, topLeft } from './faces';
import { swapControlName } from './nodes/primitives/swap';
import type { FaceEmit, IrNode, Socket } from './nodes/utils/types';
import { validateFace } from './validate';

/** Name of the definition the router mounts: the canvas with everything on it. */
export const SCREEN_DEFINITION = 'screen';

/** Name of the full-screen image the router mounts behind the canvas, when the screen has one. */
export const BACKDROP_DEFINITION = 'backdrop';

/** The namespace an addon's shared faces are emitted under. */
export const facesNamespaceOf = (addon: string): string => `${addon}_faces`;

/** A screen drawn as faces: what the face pass hands the host pass. */
export interface FaceDocument {
  /** The screen's JSON UI namespace. */
  namespace: string;
  /** The namespace of the addon's shared faces. */
  facesNamespace: string;
  /**
   * The looks this screen shares with every other screen of the addon, by
   * a name derived from each look. Merged into the addon's `faces.json`.
   */
  faces: Record<string, Control>;
  /** The screen: its canvas, its backdrop, its own definitions. Complete, static, drawable. */
  document: Document;
  /** Every place a host has to stand a mechanism, in document order. */
  sockets: readonly Socket[];
  /** The canvas, for a host that derives definitions from the whole tree. */
  root: PanelNode;
  /** The collection the host's mechanisms read from. */
  collection: string;
}

/**
 * Entries renamed by position, recursively, so a subtree baked into a shared
 * face reads the same from every screen that bakes it.
 */
const canonical = (entries: ControlEntry[]): ControlEntry[] => entries.map((entry, index) => {
  const [key, control] = Object.entries(entry)[0] ?? ['', {}];
  const base = key.includes('@') ? `@${key.split('@')[1] ?? ''}` : '';

  return {
    [`c${index}${base}`]: control.controls === undefined ? control : { ...control, controls: canonical(control.controls) },
  };
});

/**
 * Draws a solved tree as faces.
 *
 * @param doc - The solved IR.
 */
export const faceOf = (doc: IrDocument, values?: ReturnType<typeof prepareClientValues>): FaceDocument => {
  const facesNamespace = doc.faces ?? facesNamespaceOf(doc.namespace);
  const faces: Record<string, Control> = {};
  const sockets: Socket[] = [];
  const defs: Record<string, Control> = {};

  const emitNode = (node: IrNode): ControlEntry => {
    sockets.push(...socketsOf(node));

    const drawn = node.carriedLook === undefined ? definitionFor(node.kind).face(node, context) : versionsOf(node, node.carriedLook.looks);
    const fields = node.kind === 'text' || node.kind === 'image' ? node.clientValues : undefined;

    if (fields) { Object.values(drawn).forEach(control => bindClientValue(control, fields)); }

    return node.follows === undefined ? drawn : following(node, node.follows, drawn);
  };

  /**
   * A node whose look is carried: every version at the place its look puts
   * it, the build's own showing, and the node's children drawn once over them.
   * The host gates each version on the carrier; the box is the node's, so the
   * children keep the place the build solved for them.
   */
  const versionsOf = (node: IrNode, looks: readonly IrNode[]): ControlEntry => {
    const versions = looks.map((version, index): ControlEntry => {
      sockets.push({ node: version, kind: 'look' });

      const [[key, control] = ['', {}]] = Object.entries(definitionFor(version.kind).face(version, context));

      return {
        [key]: {
          ...control,
          offset: [version.rect.x - node.rect.x, version.rect.y - node.rect.y],
          ...index === 0 ? {} : { visible: false },
        },
      };
    });

    return {
      [node.name]: {
        type: 'panel',
        size: sizeOf(node.rect),
        offset: [node.rect.x, node.rect.y],
        ...topLeft,
        ...node.layer === undefined ? {} : { layer: node.layer },
        ...node.visible === false ? { visible: false } : {},
        controls: over(versions, childrenOf(node).map(child => emitNode(child))),
      },
    };
  };

  /** A node drawn while the swap it names is on. */
  const following = (node: IrNode, id: string, drawn: ControlEntry): ControlEntry =>
    Object.fromEntries(Object.entries(drawn).map(([name, control]) => [
      name,
      shownWhileOn(swapControlName(doc.namespace, id), node.visible !== false, control),
    ]));

  const shared = (nodes: readonly IrNode[]): ControlEntry[] => {
    const socketsBefore = sockets.length;
    const defsBefore = Object.keys(defs).length;
    const entries = nodes.map(node => emitNode(node));

    if (sockets.length !== socketsBefore) {
      const [first] = sockets.splice(socketsBefore);

      throw new ContainerScreenError(
        `A <${first?.node.kind ?? 'control'}> that changes at runtime is baked into a button's face. `
        + 'A face is shared by every button that looks the same, so nothing inside it can carry a value or a press.',
      );
    }

    if (Object.keys(defs).length !== defsBefore) {
      throw new ContainerScreenError(
        'A control that needs a definition of its own (a scroll, tabs, a disclosure) is baked into a button\'s face; '
        + 'put it beside the button instead.',
      );
    }

    const flows = new Map<string, FlowPanel>();

    const collect = (node: IrNode): void => {
      const flow = node.kind === 'panel' ? flowPanel(node) : undefined;

      if (flow !== undefined) { flows.set(node.name, flow); }

      childrenOf(node).forEach(collect);
    };

    nodes.forEach(collect);

    const content = flowPanels({ namespace: facesNamespace, content: { controls: entries } }, flows)['content'];

    if (content === undefined || typeof content === 'string' || 'modifications' in content) {
      throw new Error('unreachable: shared faces have a content control');
    }

    return canonical(content.controls ?? []);
  };

  const radios = collectKind(doc.root, 'swap');
  const radioGroups = new Map<string, ReturnType<FaceEmit['radioInputs']>>();
  const selectionSources = new Map<string, Control>();

  const radioInputs: FaceEmit['radioInputs'] = (group, index) => {
    const key = `${group}:${index}`;
    const cached = radioGroups.get(key);

    if (cached !== undefined) { return cached; }

    const inputs = radios.filter(node => node.exclusive && (node.group ?? node.id) === group && node.index === index)
      .map(node => ({ id: node.id, on: node.on, passive: node.passive === true }));

    radioGroups.set(key, inputs);

    return inputs;
  };

  const context: FaceEmit = {
    ns: doc.namespace, facesNs: facesNamespace, faces, defs, emitNode, shared,
    radioInputs,
    selectionSource(group, index): string {
      const name = `${doc.namespace}_selection_${group}_${index}`;

      if (selectionSources.has(name)) { return name; }

      const inputs = radioInputs(group, index);

      if (inputs.filter(input => input.passive).length !== 1) {
        throw new Error(`Selection ${group}/${index} requires exactly one persistent owner. Use a unique selection group within each screen.`);
      }

      const properties = inputs.map((_, at) => `#navigation_input_${at}`);

      selectionSources.set(name, {
        type: 'panel', size: [0, 0], ...topLeft,
        property_bag: { '#navigation_selected': inputs.some(input => input.on),
          ...Object.fromEntries(inputs.map((input, at) => [properties[at], input.on])),
        },
        bindings: [
          ...inputs.map((input, at) => ({ binding_type: 'view' as const,
            source_control_name: swapControlName(doc.namespace, input.id), source_property_name: '#toggle_state',
            target_property_name: properties[at],
          })),
          { binding_type: 'view', source_property_name: `(${properties.join(' or ')})`, target_property_name: '#navigation_selected' },
        ],
      });

      return name;
    },
  };

  const { root } = doc;

  const canvas: Control = {
    type: 'panel',
    size: root.native?.size ?? sizeOf(root.rect),
    ...root.native?.min_size === undefined ? {} : { min_size: root.native.min_size },
    ...root.native?.max_size === undefined ? {} : { max_size: root.native.max_size },
    ...topLeft,
    // The canvas keeps its children a layer above its background, exactly as
    // a panel does — see the panel face for why an equal layer is not enough.
    controls: over(surface(root.background), root.children.map(child => emitNode(child))),
  };
  const document: Document = {
    namespace: doc.namespace,
    [SCREEN_DEFINITION]: canvas,
    ...defs,
  };

  // A group's initial selections must exist even while an enclosing page is
  // hidden. Owners have zero area and no input, so their mount is screen-wide.
  const ownerNames = new Set(radios.filter(node => node.passive === true).map(node => swapControlName(doc.namespace, node.id)));
  const owners: ControlEntry[] = [];

  const detachOwners = (control: Control): void => {
    if (control.controls === undefined) { return; }

    control.controls = control.controls.flatMap((entry) => {
      if (Object.keys(entry).some(name => ownerNames.has(name))) {
        owners.push(entry);

        return [];
      }

      Object.values(entry).forEach(detachOwners);

      return [entry];
    });
  };

  detachOwners(canvas);

  canvas.controls = [...owners, ...[...selectionSources].map(([name, control]) => ({ [name]: control })), ...values?.controls ?? [], ...canvas.controls ?? []];

  if (doc.backdrop !== undefined) {
    // The whole screen, not the canvas: the router mounts it behind the
    // canvas at screen level, gated the same way.
    document[BACKDROP_DEFINITION] = {
      type: 'image',
      texture: doc.backdrop,
      size: FULL,
      keep_ratio: false,
    };
  }

  validateFace(document, faces, doc.namespace, facesNamespace);

  return {
    namespace: doc.namespace,
    facesNamespace,
    faces,
    document,
    sockets,
    root,
    collection: doc.collection,
  };
};
