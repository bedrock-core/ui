import { textLimit } from '../../components/Text';
import { hasTextChannel, valueChannelsAt } from './text';
import { selectionMaskLength } from '../../components/Selection';
import { childElements } from '../guards';
import type { JSX } from '../../jsx';
import type { VariantTable } from './probe';

/** Channels detected by the compiler and the runtime values that occupy them. */
export interface Analysis {
  /** Characters reserved for each live label. */
  readonly texts: ReadonlyMap<JSX.Element, number>;
  /** Elements whose visibility the compiler assigned a form entry. */
  readonly visibles: ReadonlySet<JSX.Element>;
  /**
   * Elements whose baked props follow state, with the looks each one takes.
   *
   * Read the same way `visibles` is: the BUILD probes for them and hands the
   * runtime the element positions through the compiled snapshot, because a
   * look that moves cannot be read off an element any more than a carried
   * `visible` can.
   */
  readonly variants: ReadonlyMap<JSX.Element, VariantTable>;
}

export const analyze = (
  tree: JSX.Element,
  visibles: ReadonlySet<JSX.Element> = new Set(),
  variants: ReadonlyMap<JSX.Element, VariantTable> = new Map(),
  positions?: readonly number[],
  textures?: readonly number[],
): Analysis => {
  if (positions !== undefined) { valueChannelsAt(tree, positions, textures); }

  const texts = new Map<JSX.Element, number>();

  const visit = (element: JSX.Element): void => {
    const length = (hasTextChannel(element) ? textLimit(element) : undefined) ?? selectionMaskLength(element);

    if (length !== undefined) {
      texts.set(element, length);
    }

    for (const child of childElements(element.props.children)) {
      visit(child);
    }
  };

  visit(tree);

  return { texts, visibles, variants };
};
