import type { ValueObservation, ValueOrigin } from '@bedrock-core/ui-runtime/compile';

export type Origins = readonly ValueOrigin[];

/** Constants contribute no dependency to a derived value. Unknowns must survive every merge. */
export function combineOrigins<T = never>(parts: readonly (readonly (ValueOrigin | T)[])[]): readonly (ValueOrigin | T)[] {
  const found = new Set(parts.flat());

  found.delete('build');

  return found.size ? [...found].sort() : ['build'];
}

/** Compare evidence with the existing channel without selecting a transport. */
export function compareValue(value: ValueObservation): ValueObservation & {
  inferred: Origins; comparison: 'match' | 'different' | 'unresolved';
} {
  const inferred = combineOrigins([
    value.origins,
    value.sameSite ? [] : ['unknown'],
    value.changed ? ['runtime'] : [],
  ]);
  const expected = inferred[0] === 'build' ? 'baked' : inferred[0];
  const comparison = !value.sameSite || inferred.length !== 1 || expected === 'unknown'
    ? 'unresolved'
    : expected === value.current ? 'match' : 'different';

  return { ...value, inferred, comparison };
}
