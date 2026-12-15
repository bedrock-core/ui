import type { JSX } from '../../jsx';
import { getCurrentFiber } from '../fabric/registry';
import type { Context } from '../fabric/types';
import type { ValueOrigin } from './valueSources';

type Origins = readonly ValueOrigin[];
interface Input {
  origins: Origins;
  fields?: Readonly<Record<string, Origins>>;
}

// Keep provenance off user props, even for components that forward every prop.
const calls = new WeakMap<JSX.Element, ReadonlyMap<string, Input>>();
const defaults = new WeakMap<Context<unknown>, Input>();
const unknown: Input = { origins: ['unknown'] };

function currentInputs(component: unknown): ReadonlyMap<string, Input> | undefined {
  const element = getCurrentFiber()[0]?.buildElement;

  return element && element.type === component ? calls.get(element) : undefined;
}

function fieldOf(input: Input | undefined, field?: string): Input {
  if (field === undefined) { return input ?? unknown; }

  return input?.fields && Object.hasOwn(input.fields, field) ? { origins: input.fields[field] } : unknown;
}

/** Generated expressions run in the creating component, before its children expand. */
export const valueInputs = {
  attach(element: JSX.Element, entries: readonly (readonly [string, Input])[]): JSX.Element {
    calls.set(element, new Map(entries));

    return element;
  },
  register(context: Context<unknown>, input: Input): Context<unknown> {
    defaults.set(context, input);

    return context;
  },
  prop(component: unknown, name: string, field?: string): Input {
    return fieldOf(currentInputs(component)?.get(name), field);
  },
  forward(component: unknown): Iterable<readonly [string, Input]> {
    return currentInputs(component) ?? [];
  },
  context(context: Context<unknown>, field?: string): Input {
    const [fiber] = getCurrentFiber();

    if (!fiber) { return unknown; }

    // Match the dispatcher's nullish fallback, including an explicit null provider.
    if (!fiber.contextSnapshot?.has(context)) { return fieldOf(defaults.get(context), field); }

    for (let parent = fiber.parent; parent; parent = parent.parent) {
      const element = parent.buildElement;

      if (element && Object.is(element.type, context)) {
        const provided = fieldOf(calls.get(element)?.get('value'), field);

        if (fiber.contextSnapshot.get(context) == null) {
          return { origins: valueInputs.merge([...provided.origins, ...fieldOf(defaults.get(context), field).origins]) };
        }

        return provided;
      }
    }

    return unknown;
  },
  merge(origins: Origins): Origins {
    const values = new Set(origins);

    values.delete('build');

    return values.size ? [...values].sort() : ['build'];
  },
};
