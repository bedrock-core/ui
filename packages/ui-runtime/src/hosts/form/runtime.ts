import type { Player } from '@minecraft/server';
import type { DisplayText } from '@bedrock-core/i18n';
import { ActionFormData } from '@minecraft/server-ui';
import { isHandler, type PressEvent } from '../../core/events';
import { embedSlotValue, isEmbedSlot } from '../../components/Embed';
import { listCount } from '../../components/List';
import { analyze, variantsAt, visiblesAt } from '../../core/ir';
import type { CompiledSnapshot } from '../../core/render/screens';
import { runInteractiveCallback, type PresentResult } from '../../core/render/present';
import type { JSX } from '../../jsx';
import { allocate, type EntryEntry } from './allocate';
import { COUNT_PREFIX, FLAG_OFF, FLAG_ON, LOOK_PREFIX } from './contract';
import { debugDiff } from './debug';
import { formLists, indicatorTag } from './lists';
import { rootOf } from '../index';
import { transitionRoutes, transitionTag } from '../../components/transition';
import { ContainerScreenError } from '../../core/types';

/**
 * Showing a screen whose layout is already in the pack.
 *
 * What is left for the runtime once a form is compiled is almost nothing: the
 * title says which screen, each entry carries that cell's live value, and the
 * response says which entry was pressed. No payload is assembled, no geometry
 * is measured, no bytes are packed — the client already has the screen and is
 * only being told what changed.
 */

/**
 * What a live `<Text>` puts on the wire, capped to its literal UTF-16 allowance.
 *
 * Exported because both form hosts have to agree on it: an action form carries
 * the string in an entry, a modal in a row, and a compiled control reads
 * whichever with the same binding. One definition, or they drift.
 *
 * A KEY is never capped. `maxLength` is how many characters the reader will
 * see, and a key is not what they see — the label resolves it — so cutting it
 * to that many characters leaves a key nothing resolves, which the client then
 * paints verbatim. That is a translated name coming out as `addon.meta.na`.
 *
 * A MESSAGE travels whole for the same reason, and for one more: the client
 * resolves it in its own language before the binding sees it, so several keys —
 * a whole breadcrumb trail — ride one entry (measured, S7).
 */
export const textValue = (element: JSX.Element, length: number): DisplayText => {
  const { value, __textMetrics: metrics } = element.props;
  const tail = typeof value === 'object' && value !== null && 'tail' in value ? value.tail : undefined;
  const isKey = typeof metrics === 'object' && metrics !== null && !Array.isArray(metrics)
    && Reflect.get(metrics, 'isKey') === true;

  if (typeof tail === 'object' && tail !== null) {
    return tail;
  }

  if (typeof tail !== 'string') {
    return '';
  }

  if (isKey) { return tail; }

  if (length <= 0) { return ''; }

  // The literal metrics precede safeLabelText's numeric guard. Authored reset
  // codes remain part of the literal; only the inserted guard travels outside its limit.
  const literal = typeof metrics === 'object' && metrics !== null ? Reflect.get(metrics, 'resolvedText') : undefined;
  const guard = typeof literal === 'string' && /^[\d-]/.test(literal) && tail.startsWith('§r') ? 2 : 0;
  const bounded = tail.slice(0, Math.max(0, Math.floor(length)) + guard);

  return bounded.replace(/[\uD800-\uDBFF]$/, '');
};

/**
 * What one entry carries.
 *
 * A cell that only reports a press still needs an entry — the engine numbers
 * `response.selection` by entry, and a control with no entry cannot be
 * attributed — so it carries the one thing about a press that changes: whether
 * it may happen at all. `FLAG_OFF` is what the compiled button reads as disabled.
 */
export const entryValue = (entry: EntryEntry): DisplayText => {
  if (entry.carrier === 'text' && entry.length !== undefined) {
    return textValue(entry.element, entry.length);
  }

  // A texture path travels whole: the compiled image binds the entry's string as its texture.
  if (entry.carrier === 'texture') {
    return textValue(entry.element, Number.MAX_SAFE_INTEGER);
  }

  // A reserved slot carries whatever the host was told the embedded screen wants there.
  if (isEmbedSlot(entry.element)) {
    return embedSlotValue(entry.element);
  }

  // A carried visible and a press's enabled write the same alphabet: FLAG_OFF
  // is the one value the compiled control treats as "off".
  if (entry.carrier === 'bool') {
    return entry.element.props.visible === false ? FLAG_OFF : FLAG_ON;
  }

  // A list's count, as digits the compiled gates compare against.
  if (entry.carrier === 'int') {
    return `${COUNT_PREFIX}${String(listCount(entry.element) ?? 0)}`;
  }

  // Which of the looks the build drew this element is wearing now. A look the
  // build never saw falls back to the one it baked, which is the reference
  // render's and the first in the table.
  if (entry.carrier === 'enum') {
    return `${LOOK_PREFIX}${String(entry.look ?? 0)}`;
  }

  return entry.element.props.enabled === false ? FLAG_OFF : FLAG_ON;
};

/**
 * Shows a compiled screen to one player and dispatches what they pressed.
 *
 * @param player - Who the form is shown to.
 * @param tree - The built tree for this present. Walked again here, so the nth
 *   entry is the nth entry on both sides by construction.
 * @param title - The compiled title, which is how the client picks the screen.
 * @returns Whether to re-present, clean up, or do nothing — what the session's
 *   lifecycle acts on.
 */
/**
 * What a compiled screen sends: its entries in order, and the value each is
 * shown with. The whole of what presenting the screen by its title needs.
 */
export const compiledValuesOf = (tree: JSX.Element, snapshot?: CompiledSnapshot): { entries: readonly EntryEntry[]; values: DisplayText[] } => {
  // The snapshot's ordinals mark the elements the build compiled bool
  // carriers for; walking them back onto this render's tree is what keeps the
  // entry count identical to the one the layout was baked against.
  const vis = snapshot?.vis;
  const looks = snapshot?.looks;
  const { entries, size } = allocate(tree, analyze(
    tree,
    vis?.length ? visiblesAt(tree, vis) : undefined,
    looks?.length ? variantsAt(tree, looks) : undefined,
    snapshot?.texts,
    snapshot?.textures,
  ));

  const values = entries.map(entryValue);
  const lists = formLists(tree);

  if (snapshot && lists.length !== (snapshot.lists?.length ?? 0)) {
    throw new ContainerScreenError('The runtime List count differs from the compiled screen.');
  }

  if (!lists.length) { return { entries, values }; }

  const result = [...entries];
  let entry = size;

  const transitions = rootOf(tree)?.props.__transitions;
  const actions = snapshot?.transitions?.actions ?? (transitions && transitionRoutes(transitions).actions);

  for (const [index, { tag: listTag, rows }] of lists.entries()) {
    for (const row of rows) {
      if (snapshot && row.shape !== snapshot.lists?.[index]) {
        throw new ContainerScreenError('The runtime List row differs from its compiled template.');
      }

      const action = row.press?.props.__transition;
      const prefix = row.indicator?.props.visible ? indicatorTag(listTag) : listTag;
      const tag = action === undefined ? prefix : prefix + transitionTag(actions?.indexOf(action) ?? -1);
      const label = row.label ? textValue(row.label, Number.MAX_SAFE_INTEGER) : '';
      const texture = row.icon ? textValue(row.icon, Number.MAX_SAFE_INTEGER) : undefined;

      if (typeof texture === 'object') { throw new ContainerScreenError('List icons must be texture paths.'); }

      const metrics = row.label?.props.__textMetrics;
      const localized = typeof metrics === 'object' && metrics && Reflect.get(metrics, 'isKey') === true;

      result.push({ entry: entry++, element: row.press ?? row.root, ...texture && { texture } });

      if (typeof label === 'string' && !localized) {
        values.push(tag + label);
      } else {
        values.push({ rawtext: [{ text: tag }, typeof label === 'string' ? { translate: label } : label] });
      }
    }
  }

  return { entries: result, values };
};

/**
 * Shows the compiled screen `title` names, with `values` as its entries, and
 * resolves to what was pressed — or undefined when the form was dismissed.
 *
 * Nothing of the screen's own script is involved: the client draws the layout
 * its pack holds for that title, so a realm that has only the title and the
 * values (a guide's replicated reference) can show another addon's screen.
 */
export async function showCompiledTitle(player: Player, title: string, values: readonly DisplayText[]): Promise<number | undefined> {
  const form = new ActionFormData();

  form.title(title);

  for (const value of values) {
    form.button(value);
  }

  const response = await form.show(player);

  return response.canceled ? undefined : response.selection;
}

export async function presentCompiledForm(
  player: Player,
  tree: JSX.Element,
  title: string,
  snapshot?: CompiledSnapshot,
  debug = false,
): Promise<PresentResult> {
  if (debug && snapshot !== undefined) {
    for (const line of debugDiff(tree, snapshot, title)) {
      console.warn(line);
    }
  }

  // The snapshot's ordinals mark the elements the build compiled bool
  // carriers for; walking them back onto this render's tree is what keeps the
  // entry count identical to the one the layout was baked against.
  const { entries, values } = compiledValuesOf(tree, snapshot);
  const form = new ActionFormData();

  form.title(title);

  // Every entry is a button() call, so the collection index a control was
  // compiled with and the selection a press comes back as are the same number.
  for (const [index, value] of values.entries()) {
    const texture = entries[index].texture;

    if (texture) { form.button(value, texture); } else { form.button(value); }
  }

  if (debug) {
    console.info(`[ui] ${title} entries ${JSON.stringify(values)}`);
  }

  return form.show(player).then((response) => {
    if (response.canceled) {
      return 'cleanup';
    }

    // By entry number rather than position: an embedded screen's entries start after the marker.
    const pressed = entries.find(entry => entry.entry === response.selection);
    const { onPress } = pressed?.element.props ?? {};

    if (pressed?.element.props.enabled === false || pressed?.element.props.visible === false || !isHandler<(event: PressEvent) => unknown>(onPress)) {
      return 'none';
    }

    return runInteractiveCallback(player, () => onPress({ player }));
  });
}
