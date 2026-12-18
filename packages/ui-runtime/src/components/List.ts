import { getCurrentFiber } from '../core/fabric';
import { ContainerScreenError } from '../core/types';
import type { JSX } from '../jsx';
import { type ControlProps, withControl } from './control';
import { Panel } from './Panel';

export const LIST_SLOT_TYPE = 'list-slot';
export const FACTORY_LIST_TYPE = 'factory-list';

/** Literal rows compile in place. Runtime action forms repeat a fixed row with
 * one label, one icon, one BP press and one liveVisible background Panel
 * at most, plus local toggles. */
export type ListProps<T> = ControlProps & {
  items: readonly T[];
  children?: never;
} & ({
  max?: never;
  row: (item: T, index: number) => JSX.Element;
} | {
  /** Compile a fixed number of slots. Unused slots receive undefined. */
  max: number;
  row: (item: T | undefined, index: number) => JSX.Element;
});

/**
 * How many rows are real this render — what the int entry carries.
 * Used by the form hosts to write the current row count.
 */
export function listCount(element: JSX.Element): number | undefined {
  if (element.type !== LIST_SLOT_TYPE) {
    return undefined;
  }

  const { count } = element.props;

  return typeof count === 'number' ? count : undefined;
}

/**
 * Characters the count's carrier reserves: the digits of `max`. Also how a
 * walk recognises a list: present exactly on `<List>` elements.
 */
export function listCapacity(element: JSX.Element): number | undefined {
  if (element.type !== LIST_SLOT_TYPE) {
    return undefined;
  }

  const { max } = element.props;

  return typeof max === 'number' && max >= 1 ? String(Math.floor(max)).length : undefined;
}

function template<T>(items: readonly T[], row: (item: T, index: number) => JSX.Element): JSX.Element {
  if (items.length) { return row(items[0], 0); }

  try {
    // A blank string also allows direct property reads on an empty data source.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- build-only sample, never dispatched
    return row('' as T, 0);
  } catch (error) {
    throw new ContainerScreenError('Cannot build an empty List template. Use direct fields or supply initial row data. ' + String(error));
  }
}

export function List<T>({ max, items, row, ...layout }: ListProps<T>): JSX.Element {
  if (max === undefined) {
    if ('__fixedItems' in layout && layout.__fixedItems === true) {
      return Panel({ flexDirection: 'column', ...layout, children: items.map(row) });
    }

    // Only the template participates in build layout. The BP renders the real
    // rows, including their press closures, once for each form presentation.
    const building = getCurrentFiber()[0]?.owner.kind === 'build';

    return {
      type: FACTORY_LIST_TYPE,
      props: {
        ...withControl({ flexDirection: 'column', ...layout }),
        children: building ? [template(items, row)] : items.map(row),
      },
    };
  }

  const capacity = Math.max(1, Math.floor(max));

  return {
    type: LIST_SLOT_TYPE,
    props: {
      ...withControl({ flexDirection: 'column', ...layout }),
      max: capacity,
      count: Math.min(items.length, capacity),
      // Every slot, every render: the shape cannot depend on the data.
      children: Array.from({ length: capacity }, (_, index) => row(items[index], index)),
    },
  };
}
