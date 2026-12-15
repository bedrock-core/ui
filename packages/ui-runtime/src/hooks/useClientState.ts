import { useRef } from './useRef';

export type ClientColor = readonly [number, number, number] | readonly [number, number, number, number];
export type ClientStateValue = boolean | number | string | ClientColor;

/** Each option is a boolean handle that can own a Swap and drive panel choices. */
export interface ClientValueState<T extends ClientStateValue> {
  readonly initial: T;
  option(value: T): ClientState;
}

/** A value selected by a native toggle on this screen instance. */
export interface ClientChoice<T> {
  readonly state: ClientState;
  readonly on: T;
  readonly off: T;
}

export interface ClientState {
  readonly initial: boolean;
  /** @internal The value selected by an exclusive Swap. */
  readonly source?: { readonly state: Binding; readonly value: ClientStateValue };
  readonly write?: { readonly slot: Binding; readonly value: ClientStateValue };
  select<const On, const Off>(on: On, off: Off): ClientChoice<On | Off>;
}

type ClientHandle<T> = T extends boolean ? ClientState : T extends number ? ClientValueState<number>
  : T extends string ? ClientValueState<string> : ClientValueState<ClientColor>;

function checkedValue(value: ClientStateValue): ClientStateValue {
  if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isSafeInteger(value))) { return value; }

  if (Array.isArray(value) && (value.length === 3 || value.length === 4)
    && Array.from(value).every(channel => typeof channel === 'number' && Number.isFinite(channel) && channel >= 0 && channel <= 1)) {
    return Object.freeze([value[0], value[1], value[2], value[3] ?? 1] as const);
  }

  throw new TypeError('useClientState expects a boolean, safe integer, string, or RGB/RGBA color with channels in [0, 1].');
}

function condition(initial: boolean, source?: ClientState['source']): ClientState {
  const state: ClientState = { initial, ...(source && { source }), select: (on, off) => ({ state, on, off }) };

  return state;
}

/** Keep a direct value on one mounted compiled screen. */
export function useClientBinding<const T extends ClientStateValue>(initial: T): ClientHandle<T>;

export function useClientBinding(initial: ClientStateValue): ClientState | ClientValueState<ClientStateValue> {
  const ref = useRef<ClientState | ClientValueState<ClientStateValue> | undefined>(undefined);

  if (ref.current) { return ref.current; }

  const seed = checkedValue(initial);

  if (typeof seed === 'boolean') { return ref.current = condition(seed); }

  const options = new Map<string, ClientState>();
  const seedKey = JSON.stringify(seed);
  const state: ClientValueState<ClientStateValue> = {
    initial: seed,
    option(input) {
      const value = checkedValue(input);

      if (typeof value !== typeof seed) { throw new TypeError('A client state option must match the type of its initial value.'); }

      const key = JSON.stringify(value);
      const existing = options.get(key);

      if (existing) { return existing; }

      const selected = condition(key === seedKey, { state, value });

      options.set(key, selected);

      return selected;
    },
  };

  return ref.current = state;
}

export type ClientSetter<T extends ClientStateValue> = (next: T | ([T] extends [number] ? never : (previous: T) => T)) => void;
type Binding = ClientState | ClientValueState<ClientStateValue>;
const setters = new WeakMap<object, Binding>();
const presses = new WeakMap<object, ClientState>();
const changes = new WeakMap<object, { state: Binding; project: (input: string) => ClientStateValue }>();

/** Lower a finite client event to the value it assigns for each possible input. */
export function clientChange(set: unknown, project: (input: string) => ClientStateValue): () => void {
  const state = clientBinding(set);

  return nativeCallback(changes, { state, project });
}

export function clientChangeValues(handler: unknown, inputs: readonly string[]): { state: Binding; values: ClientStateValue[] } | undefined {
  if (typeof handler !== 'function') { return; }

  const change = changes.get(handler);
  const state = change?.state ?? setters.get(handler);

  if (!state) { throw new Error('A client change handler requires a client state setter or a single client state assignment.'); }

  const values = inputs.map(input => checkedValue(change ? change.project(input) : input));

  if (values.some(value => typeof value !== typeof state.initial)) { throw new TypeError('A client assignment must match the state type.'); }

  return { state, values };
}

function nativeCallback<T>(registry: WeakMap<object, T>, value: T): () => never {
  const callback = (): never => { throw new Error('A client state setter can only run in a compiled client press.'); };

  registry.set(callback, value);

  return callback;
}

/** Declare client-owned state. The compiler translates its reads and writes into native bindings. */
export function useClientState(initial: boolean): [boolean, ClientSetter<boolean>];
export function useClientState(initial: number): [number, ClientSetter<number>];
export function useClientState(initial: string): [string, ClientSetter<string>];
export function useClientState(initial: ClientColor): [ClientColor, ClientSetter<ClientColor>];
export function useClientState<T extends ClientStateValue>(initial: T): [T, ClientSetter<T>];

export function useClientState<T extends string | number | boolean | ClientColor>(initial: T): [T, ClientSetter<T>] {
  const binding = useClientBinding(initial);
  const ref = useRef<[T, ClientSetter<T>] | undefined>(undefined);

  if (!ref.current) {
    ref.current = [initial, nativeCallback(setters, binding)];
  }

  return ref.current;
}

/** Compiler ABI used by preprocessed screen expressions and handlers. */
export function clientBinding(set: unknown): Binding {
  const binding = typeof set === 'function' ? setters.get(set) : undefined;

  if (!binding) { throw new Error('Expected a useClientState setter.'); }

  return binding;
}

export function clientEquals(set: unknown, value: ClientStateValue): ClientState {
  const binding = clientBinding(set);

  if ('option' in binding) { return binding.option(value); }

  if (typeof value !== 'boolean') { throw new TypeError('Expected a boolean comparison.'); }

  if (value) { return binding; }

  return condition(!binding.initial, { state: binding, value: false });
}

/** Lower JavaScript truthiness to a choice over the slot's native value. */
export function clientSelect(set: unknown, on: unknown, off: unknown): unknown {
  const binding = clientBinding(set);

  if ('select' in binding) { return binding.select(on, off); }

  if (typeof binding.initial === 'number') { return binding.option(0).select(off, on); }

  if (typeof binding.initial === 'string') { return binding.option('').select(off, on); }

  return on;
}

export function clientPress(set: unknown, operation: 'toggle' | 'set', value?: ClientStateValue): () => void {
  const binding = clientBinding(set);

  if (operation === 'toggle') {
    if (!('select' in binding)) { throw new TypeError('Only boolean client state can be toggled.'); }

    return nativeCallback(presses, binding);
  }

  if (operation !== 'set' || value === undefined || typeof value !== typeof binding.initial) {
    throw new TypeError('Invalid client state assignment.');
  }

  return nativeCallback(presses, { ...condition(false), write: { slot: binding, value: checkedValue(value) } });
}

/** Preserve the native callback through a forwarding handler without executing a script callback. */
export function clientHandler<T extends (...args: never[]) => unknown>(handler: T, direct: boolean, ...calls: unknown[]): T | (() => void) {
  const press = calls.find(isClientPress);

  if (!press) { return handler; }

  if (!direct || calls.length !== 1) { throw new Error('A client press cannot also run script effects. Forward the press directly.'); }

  return press;
}

export function stateForPress(action: unknown): ClientState | undefined {
  return typeof action === 'function' ? presses.get(action) : undefined;
}

export function isClientPress(action: unknown): action is () => void {
  return stateForPress(action) !== undefined;
}
