import { isTextElementType } from '../../components/Text';
import { IMAGE_TYPE } from '../../components/Image';
import { FACTORY_LIST_TYPE } from '../../components/List';
import { BUTTON_TYPE } from '../../components/Button';
import { MODAL_FORM_BUTTON_SLOT_TYPE } from '../../components/Form/FormButton';
import { childElements } from '../guards';
import type { JSX } from '../../jsx';

const hasBakedCaption = (element: JSX.Element): boolean =>
  element.type === BUTTON_TYPE || element.type === MODAL_FORM_BUTTON_SLOT_TYPE;

/** Values outside baked button faces, in independent document orders. */
export const valueElements = (tree: JSX.Element, reset = false): { labels: JSX.Element[]; images: JSX.Element[] } => {
  const labels: JSX.Element[] = [];
  const images: JSX.Element[] = [];

  const visit = (element: JSX.Element, eligible: boolean): void => {
    const carry = eligible && element.type !== FACTORY_LIST_TYPE && !hasBakedCaption(element);

    if (!carry && !reset) { return; }

    if (isTextElementType(element.type)) {
      if (reset) { element.props.__textChannel = false; }

      if (carry) { labels.push(element); }
    } else if (element.type === IMAGE_TYPE) {
      if (reset && element.props.__textureChannel) { element.props.__textureChannel = false; }

      if (carry) { images.push(element); }
    }

    for (const child of childElements(element.props.children)) { visit(child, carry); }
  };

  visit(tree, true);

  return { labels, images };
};

export const textElements = (tree: JSX.Element): JSX.Element[] => valueElements(tree).labels;

/** Comparable values in stable document order, including message parameters. */
export const channelValue = (element: JSX.Element): string => {
  const value = element.props.value;
  const tail = typeof value === 'object' && value !== null && 'tail' in value ? value.tail : undefined;

  return typeof tail === 'string' ? tail : JSON.stringify(tail) ?? '';
};

export const textValues = (tree: JSX.Element): string[] => textElements(tree).map(channelValue);

/** Apply the snapshot before allocating entries on a fresh render. */
export const valueChannelsAt = (tree: JSX.Element, positions: readonly number[], textures?: readonly number[]): void => {
  // Clear the whole tree first. A shared node can also occur in a baked button face.
  const { labels, images } = valueElements(tree, true);

  for (const position of positions) {
    if (labels[position]) { labels[position].props.__textChannel = true; }
  }

  for (const position of textures ?? []) {
    if (images[position]) { images[position].props.__textureChannel = true; }
  }
};

export const textChannelsAt = (tree: JSX.Element, positions: readonly number[]): void => valueChannelsAt(tree, positions);

/** Whether the compiler assigned this text a runtime value channel. */
export const hasTextChannel = (element: JSX.Element): boolean => element.props.__textChannel === true;
