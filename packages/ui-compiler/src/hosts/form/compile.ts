import type { FunctionComponent } from '@bedrock-core/ui-runtime';
import {
  allocateForm, allocateModal, analyze, valueChannelsAt, buildScreenOnce, collectFormButtons, type CompiledSnapshot, concreteRoots,
  ContainerScreenError, embedMarker, embedPlacementOf, type EmbedPlacement, FORM_COLLECTION, formTitleFor, hostFor, probeLiveness, shapeOf,
  variantsAt, visiblesAt, compileDataOf, formLists, type EntryEntry, type ModalRow,
} from '@bedrock-core/ui-runtime/compile';
import type { JSX } from '@bedrock-core/ui-runtime';
import { checkLiveness } from '../../compile';
import { hasClientBehavior, prepareClientBehavior } from '../../client-actions';
import { prepareClientValues } from '../../client-values';
import { rootOf } from '@bedrock-core/ui-runtime/compile';
import { transitionPlan, type TransitionPlan } from '../../animation/transitions';
import { staticTable, wantsStatic, type StaticScreen } from '../../static';
import { BACKDROP_DEFINITION, type FaceDocument, faceOf, facesNamespaceOf } from '../../face';
import { fill } from '../../fill';
import type { Control, Document } from '../../jsonui';
import { MODAL_COLLECTION } from '../../connectors/form';
import type { Addressing, IrNode } from '../../nodes/utils/types';
import { toIr } from '../../toIr';
import { langOf, type ScreenLang } from '../../lang';
import { carriedPositions, drawnPerLook, looksOf } from '../../looks';
import { checkTrans, transRecords } from '../../trans';
import { FORM_EMIT } from './emit';
import { TestMetadataCollector, type ScreenTestMetadata } from '../../testing';

/**
 * Compiling a form screen.
 *
 * The same pipeline a container screen goes through — build once, probe, place,
 * lower, emit — with the two halves that are the host's answered by the form:
 * what a screen's root is, and where its cells and channels live.
 *
 * The title identifies the screen. `buildFormPack` links the resulting
 * documents with their support definitions and the addon's vanilla form hook.
 */

/** Form-screen identity and optional test metadata for build integrations. */
export interface FormScreenSpec {
  /** Emit a semantic sidecar for development tooling; emitted UI is unchanged. */
  testMetadata?: boolean;
  /** Read the JSON companion for an authored resource-pack texture when needed. */
  readTextureMetadata?: (texture: string) => unknown;
  /** Screen name from the file name, e.g. `home`. */
  name: string;
  /** The addon's namespace, e.g. `drav0011_shop`. */
  namespace: string;
}

/** Compiled action or modal form, shared faces and runtime data to link with buildUiPack. */
export interface CompiledFormScreen {
  /** The native form host used by this screen. */
  kind: 'action' | 'modal';
  testMetadata?: ScreenTestMetadata;
  name: string;
  /** The addon's namespace the screen was compiled under. */
  addon: string;
  /** The JSON UI namespace: `<addon>_<name>`. */
  namespace: string;
  /** What the runtime shows the form with, and what the mount gates on. */
  title: string;
  /**
   * Set when the screen is drawn INTO another pack's: the string the host's
   * first entry carries while this screen is wanted. The router gates on it
   * in place of the title, since the title is the host's.
   */
  marker?: string;
  /** With `marker`: where the screen sits in the host's frame. Its canvas is the area; the mount places it. */
  embed?: EmbedPlacement;
  /** The JSON UI document: `screen` (+ `backdrop`) and its shared definitions. */
  document: Document;
  /** The screen as faces alone, before the host stood its mechanisms in. */
  face: FaceDocument;
  /** The namespace of the addon's shared faces, and the looks this screen contributes to it. */
  facesNamespace: string;
  faces: Record<string, Control>;
  /** Every entry the runtime has to emit, in order. The nth is `response.selection` n. */
  entries: readonly EntryEntry[];
  /**
   * What the build baked, for the generated module to register beside the
   * title: the carried-visible ordinals the runtime re-marks, and the shape
   * and baked strings `debug` diffs a render against.
   */
  snapshot: CompiledSnapshot;
  transitions?: TransitionPlan;
  hasBackdrop: boolean;
  /** The strings the text this screen composed per language adds to each language, by key. */
  lang: ScreenLang;
  /**
   * The screen as a table, when nothing about it can change: the value each
   * entry carries and its portable action metadata. Present means the shipped addon
   * needs no component for this screen — the build knows the whole of what
   * showing it requires.
   */
  table?: StaticScreen;
}

/** Namespaces are dotted into references, so a name is an identifier, not a path. */
const NAME = /^[A-Za-z0-9_-]+$/;

/**
 * Where the action form put a built tree's needs: every one is an entry, and
 * an entry is the same thing whichever it carries — a press's index, a live
 * string, or a carried visible's bool.
 */
const actionAddressing = (entries: readonly EntryEntry[], tree: JSX.Element): Addressing => ({
  cells: new Map(entries
    .filter(entry => entry.role !== undefined)
    .map(entry => [entry.element, { address: entry.entry, role: entry.role ?? 'button' }] as const)),
  channels: new Map(entries
    .filter(entry => entry.carrier === 'text' || entry.carrier === 'int' || entry.carrier === 'texture')
    .map(entry => [entry.element, { address: entry.entry, length: entry.length ?? 0 }])),
  visibles: new Map(entries
    .filter(entry => entry.carrier === 'bool')
    .map(entry => [entry.element, entry.entry])),
  looks: new Map(entries
    .filter(entry => entry.carrier === 'enum' && entry.looks !== undefined)
    .map(entry => [entry.element, {
      address: entry.entry,
      looks: looksOf(tree, entry.looks ?? { position: 0, type: '', props: [], combinations: [] }),
    }])),
});

/**
 * Where the modal put the same needs: `custom_form` rows rather than
 * `form_buttons` entries, from the SAME function the runtime writes rows
 * with, so a baked `collection_index` and a `formValues` slot cannot drift.
 * A screen is one or the other; the two numberings never meet in one map.
 */
const modalAddressing = (rows: readonly ModalRow[]): Addressing => ({
  // A multiple select owns a row per option; its cell is the first of them.
  cells: new Map(rows
    .filter(row => row.kind === 'field' && (row.member ?? 0) === 0)
    .map(row => [row.element, { address: row.row, role: 'button' as const }])),
  channels: new Map(rows
    .filter(row => row.kind === 'text' || row.kind === 'int' || row.kind === 'texture')
    .map(row => [row.element, { address: row.row, length: row.length ?? 0 }])),
  visibles: new Map(rows
    .filter(row => row.kind === 'bool')
    .map(row => [row.element, row.row])),
});

/**
 * The element whose rect is the canvas.
 *
 * A form has no marker root the way a container screen has `<Container>`, so
 * the canvas is whatever the author rendered — looked at through the providers
 * and fragments the build leaves above it. More than one concrete root has no
 * canvas to be relative to, which is a screen the compiler cannot place.
 */
const formRoot = (tree: ReturnType<typeof buildScreenOnce>): ReturnType<typeof buildScreenOnce> => {
  const roots = concreteRoots(tree);
  const [root] = roots;

  if (roots.length !== 1 || root === undefined) {
    throw new ContainerScreenError(
      `A compiled form must render exactly one element at its root; this one renders ${roots.length}.\n`
      + '  Wrap the screen in a single `<Panel>`: it is the box every rect below it is measured from.',
    );
  }

  return root;
};

/**
 * Compiles one form screen.
 *
 * @param Screen - The screen component itself, not the result of calling it.
 * @param spec - The screen's name and the addon namespace it is emitted under.
 * @throws ContainerScreenError when the spec or the tree breaks the form's rules.
 */
export function compileFormScreen(Screen: FunctionComponent, spec: FormScreenSpec, initialTree?: JSX.Element): CompiledFormScreen {
  for (const part of [spec.namespace, spec.name]) {
    if (!NAME.test(part)) {
      throw new ContainerScreenError(
        `"${part}" cannot name a screen: it becomes part of the JSON UI namespace `
        + `${spec.namespace}_${spec.name}, which allows letters, digits, "_" and "-" only.`,
      );
    }
  }

  const namespace = `${spec.namespace}_${spec.name}`;

  // A compiled form is as baked as a compiled chest screen, so the same
  // question applies — and the same answer fails the build. What differs is
  // `visible`: the form has a carrier for it, so a probe that moved one is a
  // finding rather than an error.
  const probe = probeLiveness(() => buildScreenOnce(Screen));
  const tree = initialTree ?? buildScreenOnce(Screen);

  valueChannelsAt(tree, probe.texts, probe.textures);
  const visibles = visiblesAt(tree, probe.liveVisibles);
  const host = hostFor(tree);

  if (host.id === 'chest') {
    throw new ContainerScreenError('`<Container>` is a container screen; compile it with compileScreen().');
  }

  const modal = host.id === 'form-modal';

  if (modal) {
    collectFormButtons(tree);
  }

  // A look that follows state is drawn once per look and chosen by an entry,
  // which only a host with an enum carrier can do. A modal's rows are the
  // engine's, so it carries none.
  const looks = modal ? new Map() : drawnPerLook(variantsAt(tree, probe.variants));
  const analysis = analyze(tree, visibles, looks);

  checkLiveness(probe, spec.name, {
    form: true,
    carriedLooks: carriedPositions(looks.values()),
    tree,
  });
  const embedded = embedPlacementOf(tree);

  if (embedded?.name !== undefined && !/^[A-Za-z0-9_-]+$/.test(embedded.name)) {
    throw new ContainerScreenError(`Invalid embedded page name: ${embedded.name}`);
  }

  if (embedded !== undefined && modal) {
    throw new ContainerScreenError('An embedded screen is drawn into an action form; it cannot be a <Form> modal.');
  }

  // The action form's needs are entries; the modal's are rows. One tree is
  // exactly one of the two, and each side of the branch is the same function
  // its runtime writes with — the numbering cannot drift from the bake.
  const entries = modal ? [] : allocateForm(tree, analysis).entries;
  // A screen with nothing live is shown from a table rather than from a
  // component. A modal is never one: its fields are the engine's, built per
  // present, so there is always something for the runtime to do.
  const lists = formLists(tree);
  const read = modal
    ? { reason: 'a modal builds its fields per present' }
    : lists.length ? { reason: 'a runtime List builds its rows per present' } : staticTable(entries, spec.namespace);
  const table = 'reason' in read ? undefined : read;

  checkTrans(tree, spec.name);

  if (table === undefined && wantsStatic(tree)) {
    const why = 'reason' in read ? read.reason : 'it is not static';

    throw new ContainerScreenError(
      `"${spec.name}" declares \`<Screen static>\`, but ${why}.\n`
      + '  A static screen is shown from what the build knows — its title, its baked values and\n'
      + '  the key and params each press leads to — so it can carry no live value, no handler of\n'
      + '  its own and no params that are not plain data. Drop the marker, or make every press a\n'
      + '  link with plain-data params and every string baked.',
    );
  }

  const addressing = modal ? modalAddressing(allocateModal(tree, visibles)) : actionAddressing(entries, tree);
  const testing = spec.testMetadata === true ? new TestMetadataCollector() : undefined;
  const clientNodes = new Map<JSX.Element, IrNode>();
  const ir = toIr(formRoot(tree), addressing, {
    onNode(element, node): void {
      testing?.onNode(element, node);

      if (hasClientBehavior(element)) { clientNodes.set(element, node); }
    },
    namespace,
    faces: facesNamespaceOf(spec.namespace),
    collection: modal ? MODAL_COLLECTION : FORM_COLLECTION,
  });
  const values = prepareClientValues(namespace, clientNodes, ir.root);
  const motion = rootOf(tree)?.props.__transitions;
  const transitions = motion && transitionPlan(motion, spec.namespace);

  if (transitions && embedded) { throw new ContainerScreenError('Only standalone forms can own screen transitions.'); }

  const decorate = prepareClientBehavior(tree, clientNodes, ir, values, spec.readTextureMetadata, transitions);
  const face = faceOf(ir, values);
  const title = formTitleFor(namespace);
  const document = fill(face, FORM_EMIT, title, decorate);

  return {
    name: spec.name,
    kind: modal ? 'modal' : 'action',
    addon: spec.namespace,
    namespace,
    title,
    ...transitions && { transitions },
    ...embedded === undefined ? {} : { marker: embedMarker(spec.namespace, embedded.name), embed: embedded },
    document,
    ...testing === undefined ? {} : { testMetadata: testing.finish(tree, document, `${spec.namespace}:${spec.name}`, host.id) },
    face,
    facesNamespace: face.facesNamespace,
    faces: face.faces,
    entries,
    snapshot: {
      ...transitions && { transitions: transitions.routes },
      ...compileDataOf(tree) === undefined ? {} : { data: compileDataOf(tree) },
      // Carrier-aware: the bool channels are in the fingerprint, so a runtime
      // whose visibles do not match the bake diffs loudly in `debug`.
      texts: probe.texts,
      ...lists.length && { lists: lists.map(list => list.rows[0].shape) },
      ...probe.textures?.length && { textures: probe.textures },
      shape: shapeOf(tree, analysis),
      vis: probe.liveVisibles,
      // The looks each element takes, so a screen rendered at runtime writes
      // the same choice the build drew and gated.
      // Only the ones it draws: the runtime spends an entry on every table it is
      // handed, so a table the build did not carry would shift every entry after it.
      ...looks.size > 0 ? { looks: [...looks.values()] } : {},
      // A screen rendered at runtime draws its translated texts as laid out here. A static one is
      // never rendered at runtime, so it carries none.
      ...table === undefined && transRecords(tree).length > 0 ? { trans: transRecords(tree) } : {},
    },
    ...table === undefined ? {} : { table },
    lang: langOf(ir.root),
    hasBackdrop: document[BACKDROP_DEFINITION] !== undefined,
  };
}
