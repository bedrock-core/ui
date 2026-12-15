import type { FlexSize } from '@bedrock-core/flexbox';
import type { JSX } from '@bedrock-core/ui-runtime';
import { BUTTON_TYPE, isExitButton, isNamedClientButton, MODAL_FORM_BUTTON_SLOT_TYPE } from '@bedrock-core/ui-runtime/compile';
import { ContainerScreenError } from '@bedrock-core/ui-runtime/compile';
import { CONTENT_LAYER, FULL, offsetOf, panelFace, stateFace, topLeft } from '../../faces';
import { paintState } from '../../faces/utils/hitArea';
import { pressObservers, type PressSignal } from '../../client-press';
import type { ButtonMapping, Control, ControlEntry } from '../../jsonui';
import { shapeOf } from '../index';
import { boxOf, entryControl, faceId, shareFace, sizeOf, str } from '../utils/shared';
import type { FaceEmit, IrNode, LowerContext, NodeBase, NodeDefinition, Rect } from '../utils/types';

/**
 * What a button looks like in each state. The look is the same on every host;
 * only what a press IS differs, and that is the host's
 * ([faces and hosts](../../../../../docs/README.md#faces-and-hosts)).
 */
export interface ButtonFace {
  texture: string;
  hover: string;
  pressed: string;
  /**
   * Drawn instead of `texture` while the button is disabled. Optional: a
   * button without one keeps its resting face when disabled, and only stops
   * reacting.
   */
  disabled?: string;
}

/**
 * A button, with its children baked into the face.
 *
 * The children were laid out by the flex engine like everything else, so they
 * are ordinary nodes positioned relative to the button's rect. Live text is not
 * among them: a face is a shared definition, and a channel index is not.
 */
export interface ButtonNode extends NodeBase {
  collection?: true;
  /** A native submission or exit may also signal a client animation. */
  pressEvents?: PressSignal[];
  kind: 'button';
  /** Engine-routed presses use this flag; hosted presses read their native entry. */
  enabled?: false;
  /**
   * Where the host put this button's cell. A container index on a chest, an
   * entry on a form. Absent on a button that only closes the screen: that
   * press is the client's, so the screen spends nothing on it.
   */
  address?: number;
  /**
   * The engine action this press is routed to, when it has one.
   *
   * Absent means the press is UNDETERMINED at build: script decides what it
   * does, so the screen spends a cell or an entry on it and the runtime hears
   * it. Present means the compile already knows — close the screen, submit the
   * form — so the engine routes it and nothing reaches script directly.
   *
   * Not a kind of its own either way. An action is something a button is
   * GIVEN, not a different sort of control.
   */
  action?: ButtonAction;
  /**
   * The caption a button carries as a prop rather than as children.
   *
   * A `<Button>` captions itself with what is inside it, laid out by the
   * flexbox like any child. A form's submit takes a string instead, because on
   * the interpreted path that string rides the title payload — until the two
   * become one component and this goes.
   */
  label?: string;
  /** The default native form caption is a vanilla translation key. */
  labelLocalize?: true;
  face: ButtonFace;
  /**
   * The faces this button takes when its look follows state, the build's own
   * first, and the entry that says which one it is wearing.
   *
   * Every one of them is drawn: a compiled screen cannot change a texture, so
   * it draws each look and shows the one the entry names. Absent on a button
   * whose look holds still, which is nearly all of them.
   */
  looks?: { address: number; faces: readonly { face: ButtonFace; children: IrNode[] }[] };
  children: IrNode[];
  /**
   * Drawn around what its children draw rather than in the rect the layout
   * solved: the children at their own size, and the press sized to them — so
   * it covers the glyphs the client actually shows. Declared by `<Button hug>`.
   */
  hug?: true;
  /** Clickable outset; does not change the face or its layout allocation. */
  hitSlop?: number;
  /** An input surface shares its enclosing caption's native dimensions. */
  inputFill?: true;
}

/**
 * An action the engine performs itself, so script never hears the press.
 *
 * A screen close uses the native screen route. A modal uses the routes of its
 * custom form buttons. Client actions and named presses also need no
 * server press entry.
 */
export type ButtonAction = 'close' | 'submit' | 'dismiss' | 'client';

declare module '../utils/types' {
  interface IrNodeMap {
    button: ButtonNode;
  }
}

/**
 * What a built `<Button>` looks like. The component resolves every state to a
 * concrete texture, so a missing state reads as the base one — which is also
 * why a disabled look is only kept when it differs from the resting face.
 */
export const faceOf = (props: JSX.Props): ButtonFace => {
  const texture = str(props.background);
  const locked = str(props.backgroundLocked);

  return {
    texture,
    hover: str(props.backgroundHover),
    pressed: str(props.backgroundPressed),
    ...locked === texture ? {} : { disabled: locked },
  };
};

/** What one button look is made of: its textures, its size, and what is baked into it. */
export interface FacedNode {
  face: ButtonFace;
  rect: Rect;
  children: IrNode[];
  /** A caption carried as a prop rather than as children; part of what makes a look distinct. */
  label?: string;
  /** The default native form caption is a vanilla translation key. */
  labelLocalize?: true;
  /** Set when the engine routes the press. */
  action?: ButtonAction;
}

/**
 * What lets two buttons share a definition: the same look, at the same size,
 * with the same things baked into the face.
 */
export const faceSignature = (node: FacedNode): string => JSON.stringify({
  face: node.face,
  size: sizeOf(node.rect),
  ...node.label !== undefined && node.label !== ''
    ? { label: node.label, ...node.labelLocalize === true ? { labelLocalize: true } : {} }
    : { children: node.children.map(shapeOf) },
});

/** As wide and as tall as its biggest child, which a hugging button's press is sized from. */
const HUG_PIECE: ['100%cm', '100%cm'] = ['100%cm', '100%cm'];

/** As big as its sibling: a hugging button's press, sized to the children beside it. */
const HUG_PRESS: ['100%sm', '100%sm'] = ['100%sm', '100%sm'];

/**
 * The look a button's press is drawn with. A hugging button's children are
 * drawn beside its press rather than in it, and its size is its children's, so
 * every hugging button of one look shares one — whatever it says, and however
 * wide that is in any language.
 */
export const lookOf = (node: ButtonNode): FacedNode => (node.hug === true || node.inputFill === true
  ? { face: node.face, rect: { x: 0, y: 0, width: 0, height: 0 }, children: [],
      ...node.action === undefined ? {} : { action: node.action } }
  : node);

/** The size a button's press definition is drawn at: the rect, or all of a hugging button's press. */
export const pressSizeOf = (node: ButtonNode): [FlexSize, FlexSize] =>
  node.hug === true || node.inputFill === true || node.native?.size?.some(value => typeof value === 'string') ? FULL : sizeOf(node.rect);

/** The shared definitions one button look has, fully qualified. */
export interface ButtonFaces {
  /** The face id: what the host names its mechanism definitions after. */
  id: string;
  rest: string;
  hover: string;
  pressed: string;
  /** Present only when the author gave a disabled texture. */
  disabled?: string;
}

/**
 * The entry a pressable button was given.
 *
 * Only a button that closes the screen has none, and that one declares no
 * press socket, so nothing that fills a press is ever handed one.
 */
export const pressAddress = (node: ButtonNode): number => node.address ?? 0;

/**
 * How each action is reached, verbatim from the source it was taken from.
 *
 * `close` is vanilla's own close button. `submit` and `dismiss` are copied
 * from `flow_button_inner`, mapping types included: `menu_ok` is
 * FOCUSED there, not pressed, and the pair click where a screen's close is
 * silent. `button.submit_custom_form` is the modal's own submit, which is
 * where that name comes from rather than from guesswork.
 *
 * Matching a shape that is known to work beats a shape that looks reasonable,
 * which is why the two that both close a screen are not folded together.
 */
const ROUTES = {
  close: { to: 'button.menu_exit', held: 'pressed', clicks: false },
  submit: { to: 'button.submit_custom_form', held: 'focused', clicks: true },
  dismiss: { to: 'button.menu_exit', held: 'focused', clicks: true },
} as const satisfies Record<Exclude<ButtonAction, 'client'>, { to: string; held: ButtonMapping['mapping_type']; clicks: boolean }>;

const mappingsFor = (action: Exclude<ButtonAction, 'client'>): ButtonMapping[] => [
  { from_button_id: 'button.menu_select', to_button_id: ROUTES[action].to, mapping_type: 'pressed' },
  { from_button_id: 'button.menu_ok', to_button_id: ROUTES[action].to, mapping_type: ROUTES[action].held },
];

/**
 * The caption a labelled button draws, centred on the face in BOTH axes.
 *
 * A label sized to the whole button draws its text at the top of that box, so
 * centring the box changes nothing — the text still sits at the top edge.
 * Sizing the label to its own content and anchoring THAT to the centre is what
 * puts the text in the middle; `text_alignment` then handles the horizontal.
 */
const labelCaption = (label: string, localize = false): Control => ({
  type: 'label',
  size: ['100%', 'default'],
  anchor_from: 'center',
  anchor_to: 'center',
  text_alignment: 'center',
  text: label,
  localize,
});

/** One state's look: the texture, with the shared caption definition over it. */
const look = (texture: string, content: string | undefined): Control =>
  stateFace(texture, content === undefined ? [] : [{ [`caption@${content}`]: {} }]);

/**
 * Registers a button look's faces with the addon and names them.
 *
 * One definition per state, plus one for the caption every state references,
 * so a caption is emitted once however many faces a button has. Named by the
 * look, so every screen of the addon that draws this button draws these.
 */
export const shareButtonFaces = (node: FacedNode, ctx: FaceEmit): ButtonFaces => {
  const labelled = node.label !== undefined && node.label !== '';
  const id = faceId(labelled ? 'modal_button' : 'button', faceSignature(node));
  const { faces, facesNs } = ctx;
  const content = labelled || node.children.length > 0 ? `${facesNs}.${id}_content` : undefined;

  if (content !== undefined) {
    shareFace(faces, `${id}_content`, labelled
      ? labelCaption(node.label ?? '', node.labelLocalize === true)
      : {
          type: 'panel',
          size: FULL,
          ...topLeft,
          controls: ctx.shared(node.children),
        });
  }

  const { face } = node;

  const named = {
    id,
    rest: shareFace(faces, id, look(face.texture, content)),
    hover: shareFace(faces, `${id}_hover`, look(face.hover, content)),
    pressed: shareFace(faces, `${id}_pressed`, look(face.pressed, content)),
    ...face.disabled === undefined
      ? {}
      : { disabled: shareFace(faces, `${id}_disabled`, look(face.disabled, content)) },
  };

  return {
    ...named,
    rest: `${facesNs}.${named.rest}`,
    hover: `${facesNs}.${named.hover}`,
    pressed: `${facesNs}.${named.pressed}`,
    ...named.disabled === undefined ? {} : { disabled: `${facesNs}.${named.disabled}` },
  };
};

/**
 * Which engine action a button was written as, if any.
 *
 * A `Form.Button` says so in a prop; an ordinary `<Button>` says so by the
 * handler `useExit()` gave it, which only this lowering can see.
 */
const actionOf = (element: JSX.Element, type: string): ButtonAction | undefined => {
  if (type === MODAL_FORM_BUTTON_SLOT_TYPE) {
    // `buttonKind`, not `type`: the element's `type` is the JSX host type.
    return str(element.props.buttonKind) === 'exit' ? 'dismiss' : 'submit';
  }

  if (element.props.__clientAction !== undefined || isNamedClientButton(element)) { return 'client'; }

  return isExitButton(element) ? 'close' : undefined;
};

/**
 * The faces a button takes, when the build saw its look follow state.
 *
 * Each look is read with the same `faceOf` the element itself is read with, so
 * a texture the author resolved through a theme lands here the way the
 * reference render's did.
 */
const variantFaces = (element: JSX.Element, ctx: LowerContext): { looks?: ButtonNode['looks'] } => {
  const carried = ctx.lookOf(element);

  return carried === undefined
    ? {}
    : {
        looks: {
          address: carried.address,
          faces: carried.looks.map(look => ({ face: faceOf(look.props), children: ctx.children(look, ctx.own) })),
        },
      };
};

export const buttonDefinition: NodeDefinition<ButtonNode> = {
  kind: 'button',
  types: [BUTTON_TYPE, MODAL_FORM_BUTTON_SLOT_TYPE],

  lower(element, type, ctx): ButtonNode {
    const { props } = element;
    const action = actionOf(element, type);

    return {
      kind: 'button',
      ...action !== undefined && props.enabled === false ? { enabled: false as const } : {},
      name: ctx.name(action ?? 'button'),
      rect: ctx.rect,
      ...ctx.decoration,
      // An action the engine performs needs nothing from the host; an
      // undetermined press needs a cell the runtime can hear.
      ...props.__collectionField
        ? { collection: true as const }
        : action === undefined ? { address: ctx.cellOf(element).address } : { action },
      ...typeof props.label === 'string' ? { label: props.label, ...props.__labelLocalize === true ? { labelLocalize: true as const } : {} } : {},
      ...props.__hug === true ? { hug: true as const } : {},
      ...typeof props.__hitSlop === 'number' ? { hitSlop: props.__hitSlop } : {},
      face: faceOf(props),
      ...variantFaces(element, ctx),
      // Baked into the face, relative to the button like any other child.
      children: ctx.children(element, ctx.own),
    };
  },

  children: node => node.children,

  // A press the screen has to report is a socket; a press the engine routes is
  // not, because the client performs it and script hears the result.
  socket: node => (node.action === undefined && !node.collection ? 'press' : undefined),

  face(node, ctx) {
    if (node.collection) {
      const faces = shareButtonFaces({ ...node, children: [] }, ctx);

      return panelFace({ ...boxOf(node), children: [
        { press: {
          type: 'button', size: FULL, ...topLeft, focus_enabled: true, focus_magnet_enabled: true,
          default_control: 'default', hover_control: 'hover', pressed_control: 'pressed',
          controls: [{ [`default@${faces.rest}`]: {} }, { [`hover@${faces.hover}`]: {} }, { [`pressed@${faces.pressed}`]: {} }],
        } },
        ...node.children.map(child => raise(ctx.emitNode(child), CONTENT_LAYER)),
      ] });
    }

    if (node.hug === true) {
      return hugFace(node, ctx);
    }

    const faces = shareButtonFaces(lookOf(node), ctx);

    // Every look this button takes is drawn, so the host has a face to show
    // for whichever the entry names. The resting one is `faces` above.
    for (const look of node.looks?.faces ?? []) {
      shareButtonFaces({ ...lookOf(node), ...look }, ctx);
    }

    if (node.action !== undefined) {
      const box = entryControl(panelFace({ ...boxOf(node), children: [] }));
      const native: Control = {
        ...box,
        type: 'button',
        ...node.hitSlop === undefined
          ? {}
          : {
              size: [node.rect.width + node.hitSlop * 2, node.rect.height + node.hitSlop * 2],
              offset: [node.rect.x - node.hitSlop, node.rect.y - node.hitSlop],
            },
        ...node.enabled === false ? { enabled: false } : {},
        default_control: 'default',
        hover_control: 'hover',
        pressed_control: 'pressed',
        locked_control: 'locked',
        ...node.action === 'client' || ROUTES[node.action].clicks ? { sound_name: 'random.click', sound_volume: 1, sound_pitch: 1 } : {},
        button_mappings: node.action === 'client' ? [] : mappingsFor(node.action),
      };

      native.controls = [
        { [`default@${faces.rest}`]: {} },
        { [`hover@${faces.hover}`]: {} },
        { [`pressed@${faces.pressed}`]: {} },
        { [`locked@${faces.disabled ?? faces.rest}`]: {} },
      ].map(entry => paintState(entry, node.hitSlop));

      if (node.pressEvents) { native.controls.push(...pressObservers(node.pressEvents)); }

      return { [node.name]: native };
    }

    // At rest: the resting face at the button's place, a SHARED definition
    // referenced rather than drawn — every button that looks the same draws
    // the same one. A host stands its mechanism here and reaches the other
    // states through the same faces.
    return node.inputFill === true
      ? { [node.name]: { type: 'panel', size: FULL, ...topLeft, controls: [{ [`face@${faces.rest}`]: {} }] } }
      : panelFace({ ...boxOf(node), children: [{ [`face@${faces.rest}`]: {} }] });
  },
};

/**
 * A hugging button: its children at their own size, and beside them the press
 * that stands where the button's name is, sized to them.
 *
 * The shape pressable text is made of in the engine — a panel as big as its
 * biggest child, holding the label and a button as big as its sibling — so the
 * press follows the glyphs the client draws rather than the ones the build
 * measured. The press sits under the children, which are raised to the layer a
 * button's caption is drawn at: the press's own face textures sit a layer inside it,
 * so a smaller lift would tie with them and the face could draw over the text.
 */
const hugFace = (node: ButtonNode, ctx: FaceEmit): ControlEntry => {
  if (node.action !== undefined) {
    throw new ContainerScreenError(`A hugging button cannot close or submit (${node.name}): only a press script or a link hears can hug its text.`);
  }

  const faces = shareButtonFaces(lookOf(node), ctx);

  return {
    [`${node.name}_piece`]: {
      type: 'panel',
      size: HUG_PIECE,
      offset: offsetOf(node.rect),
      ...topLeft,
      ...node.layer === undefined ? {} : { layer: node.layer },
      ...node.visible === false ? { visible: false } : {},
      controls: [
        ...node.children.map(child => raise(ctx.emitNode(child), CONTENT_LAYER)),
        { [node.name]: { type: 'panel', size: HUG_PRESS, ...topLeft, layer: 1, controls: [{ [`face@${faces.rest}`]: {} }] } },
      ],
    },
  };
};

/** One entry, at a layer. */
const raise = (entry: ControlEntry, layer: number): ControlEntry =>
  Object.fromEntries(Object.entries(entry).map(([name, control]) => [name, { ...control, layer }]));
