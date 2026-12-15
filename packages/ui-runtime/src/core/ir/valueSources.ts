import { liveTexture } from '../../components/Image';
import type { JSX } from '../../jsx';
import { valueInputs } from './valueInputs';

export type ValueOrigin = 'build' | 'runtime' | 'client' | 'unknown';

export interface ValueSource {
  readonly site: string;
  readonly origins: readonly ValueOrigin[];
}

export interface ValueObservation extends ValueSource {
  readonly position: number;
  readonly property: 'children' | 'texture' | 'visible';
  readonly changed: boolean;
  readonly sameSite: boolean;
  readonly current: 'baked' | 'runtime' | 'client';
}

interface Tracked {
  source: ValueSource;
  element: JSX.Element;
  position: number;
  property: ValueObservation['property'];
  ordinal: number;
  sameSite: boolean;
}

/** Reuse comparable renders. A sample can reveal movement, never prove constancy. */
export function observeValues(elements: readonly JSX.Element[], labels: JSX.Element[], images: JSX.Element[], candidates: JSX.Element[]): {
  compare(sample: readonly JSX.Element[]): void;
  select(texts: Set<number>, textures: Set<number>, visibles: Set<number>): ValueObservation[];
} | undefined {
  if (!elements.some(element => element.props.__valueSource || element.props.__visibleSource)) { return undefined; }

  const positions = new Map(elements.map((element, index) => [element, index]));
  const tracked: Tracked[] = [];

  const track = (nodes: JSX.Element[], property: ValueObservation['property']): void => {
    nodes.forEach((element, ordinal) => {
      const source = property === 'visible' ? element.props.__visibleSource : element.props.__valueSource;
      const position = positions.get(element);

      if (source && position !== undefined) { tracked.push({ source, element, position, property, ordinal, sameSite: true }); }
    });
  };

  track(labels, 'children');
  track(images, 'texture');
  track(candidates, 'visible');

  if (!tracked.length) { return undefined; }

  tracked.sort((a, b) => a.position - b.position);

  return {
    compare(sample: readonly JSX.Element[]): void {
      for (const item of tracked) {
        const node = sample[item.position];
        const source = item.property === 'visible' ? node?.props.__visibleSource : node?.props.__valueSource;

        if (source?.site !== item.source.site || node?.type !== item.element.type) {
          item.sameSite = false;
        } else {
          const origins = source.origins;

          if (origins.some(origin => !item.source.origins.includes(origin))) {
            item.source = { ...item.source, origins: valueInputs.merge([...item.source.origins, ...origins]) };
          }
        }
      }
    },
    select(texts, textures, visibles): ValueObservation[] {
      return tracked.map(({ source, position, property, ordinal, element, sameSite }) => {
        const channels = property === 'children' ? texts : property === 'texture' ? textures : visibles;
        const client = property === 'children' ? element.props.__clientText : property === 'visible' ? element.props.__clientVisible : element.props.__clientTexture;
        const changed = channels.has(ordinal);
        const runtime = source.origins.includes('runtime') && !source.origins.includes('client');
        const fixed = sameSite && source.origins.length === 1 && source.origins[0] === 'build';
        const forced = property === 'texture'
          ? liveTexture(element)
          : property === 'visible' ? element.props.liveVisible === true : element.props.__forceText === true;

        if (client !== undefined) {
          channels.delete(ordinal);
        } else if (runtime || forced || (property === 'children' && !fixed && element.props.__textDynamic === true)) {
          channels.add(ordinal);
        }

        return {
          ...source, position, property, changed: changed && sameSite, sameSite,
          current: client !== undefined ? 'client' : channels.has(ordinal) ? 'runtime' : 'baked',
        };
      });
    },
  };
}
