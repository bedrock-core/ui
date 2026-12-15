/** @jsxImportSource @bedrock-core/ui-runtime */
import { evaluate, type Scalar } from '../__fixtures__/binding-expression';
import { createStackNavigator, createStaticNavigation, Link } from '@bedrock-core/navigation';
import { Button, Container, createContext, Image, Panel, Screen, Text, useClientState, useContext, useState,
  type ClientColor, type ClientSetter, type ClientStateValue, type JSX } from '@bedrock-core/ui-runtime';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { eachControl, find } from '../__fixtures__/helpers';
import { compileScreen } from '../compile';
import { compileFormScreen } from '../hosts/form/compile';
import type { Control, Document } from '../jsonui';
import { transformClientState } from '../builder/transforms/client-state';

const spec = { namespace: 'test', name: 'client_state' };
const controlsOf = (doc: Document): Control[] => {
  const found: Control[] = [];
  eachControl(doc, (_, control) => found.push(control));
  return found;
};

describe('screen-local client state', () => {
  it('reads the active route name from a navigator into string state, including a leaf with no outgoing links', () => {
    const Navigation = createStaticNavigation(createStackNavigator({
      screens: { Home: () => <Link route="Leaf" />, Leaf: () => <Text>Leaf body</Text> },
      screenOptions: { headerShown: false },
    }), { clientNavigation: { lazyPages: true, history: 'recent' } });
    function App(): JSX.Element {
      const [route, setRoute] = useClientState('Home');
      return <Screen><Panel><Text>{route}</Text><Navigation onRouteChange={setRoute} /></Panel></Screen>;
    }
    const { document } = compileFormScreen(App, spec);
    for (const [page, text] of ['Home', 'Leaf'].entries()) {
      const frame = document['reading_0_page_' + page] as Control;
      const source = frame.controls![0].reading.$reading_0_value;
      const [, owner] = find(document, name => name === source);
      expect(owner.property_bag).toMatchObject({ '#id': page, '#text': '§r' + text });
    }
    expect(JSON.stringify(document.reading_0_overlay)).toContain('$reading_0_value');
    expect(JSON.stringify(document.reading_0_page_1)).toContain('overlay@');
    const opening = (document.reading_0_page_0 as Control).controls![0].reading.controls!;
    const front = opening.find(entry => entry.front)!.front;
    expect(front.property_bag).toMatchObject({ '#visible': true });
    expect(front.controls).toContainEqual({ ['overlay@' + document.namespace + '.reading_0_overlay']: {} });
    expect(opening.some(entry => entry.overlay)).toBe(false);
    expect(JSON.stringify(document.reading_0_page_0)).toContain('#collection_length');
    expect(JSON.stringify(document.screen)).not.toContain('$reading_0_value');
    expect(controlsOf(document).flatMap(control => control.button_mappings ?? []).some(mapping => mapping.consume_event === false)).toBe(false);
    expect(JSON.stringify(document.reading_0_page_1)).not.toContain('$read_reader');
    expect(JSON.stringify(document)).not.toContain('$read_child');
    expect(document).not.toHaveProperty('reading_0_idle');
  });

  it('omits route listeners and press mappings when every page projects the same state', () => {
    const Navigation = createStaticNavigation(createStackNavigator({
      screens: { Home: () => <Link route="Leaf" />, Leaf: () => <Text>Leaf body</Text> },
      screenOptions: { headerShown: false },
    }), { clientNavigation: { lazyPages: true, history: 'recent' } });
    function App(): JSX.Element {
      const [route, setRoute] = useClientState('Guide');
      return <Screen><Panel><Text>{route}</Text><Navigation onRouteChange={() => setRoute('Guide')} /></Panel></Screen>;
    }
    const { document } = compileFormScreen(App, spec);
    const mappings = controlsOf(document).flatMap(control => control.button_mappings ?? []);
    expect(mappings.some(mapping => mapping.to_button_id === 'toggle.toggle_on')).toBe(false);
    expect(mappings.some(mapping => mapping.consume_event === false)).toBe(false);
    expect(document).not.toHaveProperty('reading_0_overlay');
  });

  it('accepts direct values and rejects lazy initializers without invoking them', () => {
    type Seed = Parameters<typeof useClientState>[0];
    expectTypeOf<Seed>().toEqualTypeOf<ClientStateValue>();
    expectTypeOf<Parameters<ClientSetter<number>>[0]>().toEqualTypeOf<number>();
    expectTypeOf<Extract<Seed, () => boolean>>().toBeNever();
    expectTypeOf<Parameters<typeof useState<number>>[0]>().toEqualTypeOf<number | (() => number)>();
    let called = false;
    for (const bad of [() => { called = true; return true; }, null, {}, NaN, Infinity, -1.5, Number.MAX_SAFE_INTEGER + 1, [0, 1], [1, 0, 2]]) {
      expect(() => compileFormScreen(() => {
        useClientState(bad as ClientStateValue);
        return <Screen><Panel /></Screen>;
      }, spec)).toThrow('useClientState expects');
    }
    expect(called).toBe(false);
  });

  it('reads and writes typed values on forms and virtual containers without BP entries', () => {
    function Fields(): JSX.Element {
      const [count, setCount] = useClientState(-7);
      const [title, setTitle] = useClientState('café 2');
      const [tint, setTint] = useClientState([1, 0, 0]);
      const [flag, setFlag] = useClientState(true);
      expectTypeOf<typeof count>().toEqualTypeOf<number>();
      expectTypeOf<typeof title>().toEqualTypeOf<string>();
      expectTypeOf<typeof tint>().toEqualTypeOf<ClientColor>();
      expectTypeOf<typeof setFlag>().toEqualTypeOf<ClientSetter<boolean>>();
      return <Panel>
        <Button onPress={() => setCount(16777217)} />
        <Button onPress={() => setTitle('')} /><Button onPress={() => setTitle('café 2')} />
        <Button onPress={() => setTint([0, 0.5, 1, 0.75])} /><Button onPress={() => setFlag(v => !v)} />
        <Text width={80}>{count}</Text><Text width={80} color={tint}>{title}</Text>
        <Text width={80}>{flag}</Text><Image color={tint} texture="textures/ui/White" />
        <Panel visible={count === -7} />
      </Panel>;
    }
    const form = compileFormScreen(() => <Screen><Fields /></Screen>, spec);
    const container = compileScreen(() => <Container virtual><Fields /></Container>, spec);
    expect(form.entries).toHaveLength(0);
    expect(container.allocation.channels).toBe(0);
    for (const doc of [form.document, container.document]) {
      const controls = controlsOf(doc);
      expect(controls.map(c => c.property_bag)).toEqual(expect.arrayContaining([
        expect.objectContaining({ '#text_0': '§r-7', '#text_1': '§r16777217', '#is_0': true }),
        expect.objectContaining({ '#text_0': '§rcafé 2', '#text_1': '§r' }),
        expect.objectContaining({ '#color_0': [1, 0, 0, 1], '#color_1': [0, 0.5, 1, 0.75] }),
        expect.objectContaining({ '#id': 1, '#text': '§rtrue' }),
      ]));
      const radios = controls.filter(c => c.radio_toggle_group);
      expect(radios).toHaveLength(4);
      expect(new Set(radios.map(c => c.toggle_name)).size).toBe(3);
      expect(controls.filter(c => c.text === '#text')).toHaveLength(3);
      expect(controls.filter(c => c.color === '#color')).toHaveLength(2);
    }
  });

  it('shares a client string between a label and a raw texture path without BP entries', () => {
    function Pictures(): JSX.Element {
      const [path, setPath] = useClientState('textures/ui/a');
      const [flag, setFlag] = useClientState(false);

      return <Panel>
        <Button onPress={() => setPath('textures/ui/b')} />
        <Button onPress={() => setFlag(!flag)} />
        <Text width={100}>{path}</Text>
        <Image width={16} height={16} texture={path} />
        <Image width={16} height={16} texture={flag ? 'textures/ui/c' : 'textures/ui/d'} />
      </Panel>;
    }

    const form = compileFormScreen(() => <Screen><Pictures /></Screen>, spec);
    const container = compileScreen(() => <Container virtual><Pictures /></Container>, spec);

    expect(form.entries).toHaveLength(0);
    expect(container.allocation.channels).toBe(0);
    for (const doc of [form.document, container.document]) {
      const controls = controlsOf(doc);
      expect(controls.map(c => c.property_bag)).toEqual(expect.arrayContaining([
        expect.objectContaining({ '#text_1': '§rtextures/ui/b', '#path_0': 'textures/ui/a', '#path_1': 'textures/ui/b' }),
        expect.objectContaining({ '#projection_0_1': 'textures/ui/c', '#projection_0_0': 'textures/ui/d' }),
      ]));
      const paths = controls.filter(c => c.texture === '#texture').map(c =>
        c.bindings?.find(b => b.target_property_name === '#texture')?.source_property_name);
      expect(paths).toEqual(['#path', '#projection_0']);
    }
  });

  it('reports a BP-driven texture on a host without a string texture channel', () => {
    function Example(): JSX.Element {
      const [active] = useState(false);
      return <Container virtual><Image width={16} height={16} texture={active ? 'a' : 'b'} /></Container>;
    }

    expect(() => compileScreen(Example, spec)).toThrow('Chest screens have no texture carrier');
  });

  it('keeps client tints on live form text and textures', () => {
    function Example(): JSX.Element {
      const [tint, setTint] = useClientState([1, 0, 0]);
      return <Screen><Panel>
        <Button onPress={() => setTint([0, 1, 0])} />
        <Text live color={tint}>From BP</Text><Image live color={tint} texture="textures/ui/White" />
      </Panel></Screen>;
    }
    const tinted = controlsOf(compileFormScreen(Example, spec).document).filter(c => c.color === '#color');
    expect(tinted).toHaveLength(2);
    for (const c of tinted) {
      expect(c.bindings?.some(b => b.binding_type === 'collection')).toBe(true);
      expect(c.bindings?.some(b => b.target_property_name === '#color')).toBe(true);
    }
  });

  it('lowers a ternary to native sizing and forwards the press through context', () => {
    const Context = createContext<() => void>(() => {});
    const Toggle = (): JSX.Element => <Button onPress={useContext(Context)} />;
    function Example(): JSX.Element {
      const [compact, setCompact] = useClientState(false);
      return <Screen><Context value={() => setCompact(!compact)}>
        <Panel width="100%" height="100%" alignItems="center" justifyContent="center">
          <Panel width={compact ? 180 : '100%'} height={compact ? 96 : '80%'} background="textures/test/frame">
            <Toggle /><Panel visible={compact}><Image texture="textures/test/content" /></Panel>
          </Panel>
        </Panel>
      </Context></Screen>;
    }
    const out = compileFormScreen(Example, spec);
    const controls = controlsOf(out.document);
    expect(controls.filter(c => c.type === 'toggle')).toHaveLength(1);
    expect(controls.filter(c => c.size?.[0] === '50% - 90px')).toHaveLength(2);
    expect(controls.filter(c => c.size?.[1] === '50% - 48px')).toHaveLength(2);
    expect(controls.filter(c => c.size?.[1] === '10%' && c.visible === true)).toHaveLength(2);
    expect(controls.filter(c => c.texture === 'textures/test/content')).toHaveLength(1);
    expect(out.entries).toHaveLength(0);
    expect(compileFormScreen(Example, spec).document).toEqual(out.document);
  });

  it('selects signed, zero and large integers without reading a previous frame', () => {
    function Choices(): JSX.Element {
      const [count, setCount] = useClientState(0);
      return <Panel>
        <Button onPress={() => setCount(-7)} />
        <Button onPress={() => setCount(0)} />
        <Button onPress={() => setCount(16777217)} />
        <Button onPress={() => setCount(-7)} />
        <Text width={85}>{count}</Text>
        <Panel visible={count === -7} />
      </Panel>;
    }

    const form = compileFormScreen(() => <Screen><Choices /></Screen>, spec);
    const container = compileScreen(() => <Container virtual><Choices /></Container>, spec);

    expect(form.entries).toHaveLength(0);
    expect(container.allocation.channels).toBe(0);
    for (const doc of [form.document, container.document]) {
      const options = new Map<string, number>();
      eachControl(doc, (name, control) => {
        if (control.radio_toggle_group) {
          expect(control.toggle_group_default_selected).toBe(1);
          options.set(name, control.toggle_group_forced_index!);
        }
      });
      expect([...options.values()].sort()).toEqual([0, 1, 2, 3]);

      const source = controlsOf(doc).find(c => c.property_bag?.['#text_1'] === '§r-7')!;
      for (const [chosen, expected] of [[1, 0], [0, -7], [2, 16777217], [3, -7]] as const) {
        const values = { ...source.property_bag } as Record<string, Scalar>;

        // Each read must resolve from a constant, an input, or an earlier binding.
        for (const binding of source.bindings!) { delete values[binding.target_property_name!]; }
        for (const binding of source.bindings!) {
          const owner = binding.source_control_name;
          const expression = binding.source_property_name!;

          if (owner) { expect(options.has(owner)).toBe(true); }
          const inputs = owner ? { '#toggle_state': options.get(owner) === chosen } : values;
          for (const key of expression.replace(/'[^']*'/g, '').match(/#\w+/g) ?? []) {
            expect(inputs).toHaveProperty(key);
          }
          values[binding.target_property_name!] = evaluate(expression, inputs);
        }

        expect(values['#text']).toBe('§r' + expected);
        expect(values['#is_1']).toBe(expected === -7);
      }
    }
  });

  it('rejects fractions in assignments and comparisons', () => {
    function Assign(): JSX.Element {
      const [, set] = useClientState(0);
      return <Screen><Button onPress={() => set(0.5)} /></Screen>;
    }
    function Compare(): JSX.Element {
      const [value] = useClientState(0);
      return <Screen><Panel visible={value === 1.5} /></Screen>;
    }
    expect(() => compileFormScreen(Assign, spec)).toThrow('safe integer');
    expect(() => compileFormScreen(Compare, spec)).toThrow('safe integer');
  });

  it('derives a boolean from multiple toggle inputs without reading a prior frame', () => {
    function Example(): JSX.Element {
      const [enabled, setEnabled] = useClientState(true);
      return <Screen><Panel>
        <Button onPress={() => setEnabled(!enabled)} />
        <Button onPress={() => setEnabled(previous => !previous)} />
        <Text>{enabled}</Text>
      </Panel></Screen>;
    }

    const form = compileFormScreen(Example, spec);
    const source = controlsOf(form.document).find(c => c.property_bag?.['#initial'] === true)!;

    expect(form.entries).toHaveLength(0);
    for (const [first, second] of [[false, false], [true, false], [true, true], [false, true]]) {
      const values = { ...source.property_bag } as Record<string, Scalar>;
      const inputs = [first, second];
      for (const binding of source.bindings!) {
        const from = binding.source_control_name ? { '#toggle_state': inputs.shift()! } : values;
        values[binding.target_property_name!] = evaluate(binding.source_property_name!, from);
      }
      expect(values['#text']).toBe('§r' + (first === second));
    }
  });

  it('diagnoses a boolean that would need to remember which kind of control was pressed last', () => {
    function Example(): JSX.Element {
      const [enabled, setEnabled] = useClientState(false);
      return <Screen><Panel>
        <Button onPress={() => setEnabled(!enabled)} />
        <Button onPress={() => setEnabled(false)} />
      </Panel></Screen>;
    }

    expect(() => compileFormScreen(Example, spec)).toThrow('toggle buttons or direct assignments');
  });

  it.each(['n => n + 1', 'n => n - 1', 'count + 1', 'count * 2', 'count / 2', '1 + count', 'count % 3'])(
    'rejects arithmetic in a numeric setter (%s)', expression => {
      const code = "import {useClientState} from '@bedrock-core/ui'; function Page(){const [count, set] = useClientState(0);"
        + 'return <Button onPress={() => set(' + expression + ')} />}';

      expect(() => transformClientState(code, 'Page.tsx')).toThrow('Client state arithmetic');
    },
  );

  it('rejects mixed server side effects in a client writer', () => {
    const code = "import { useClientState as local } from '@bedrock-core/ui'; function Page() {const [x, set] = local(0);"
      + "return <Button onPress={() => {notify(); set(1)}}/>}";
    expect(() => transformClientState(code, 'Page.tsx')).toThrow('single-write');
  });

  it('updates native dimensions, conditional children and aliases from their original slots', () => {
    function Example(): JSX.Element {
      const [width, setWidth] = useClientState(96);
      const [shown, setShown] = useClientState(true);
      const alias = shown;
      const hidden = alias === false;
      return <Screen><Panel alignItems="center">
        <Button onPress={() => setWidth(160)} /><Button onPress={() => setShown(!alias)} />
        {alias && <Text width={width}>Details</Text>}
        <Text>{hidden}</Text>
      </Panel></Screen>;
    }
    const result = compileFormScreen(Example, spec);
    const controls = controlsOf(result.document);
    expect(result.entries).toHaveLength(0);
    expect(controls.some(c => c.size?.[0] === '50% - 48px')).toBe(true);
    expect(controls.some(c => c.size?.[0] === '50% - 80px')).toBe(true);
    expect(controls.some(c => c.bindings?.some(b => b.source_property_name === '(#id = 0)'))).toBe(true);
  });

  it('diagnoses an expression that would otherwise freeze at its initial value', () => {
    const code = "import {useClientState} from '@bedrock-core/ui'; function Page(){const [count] = useClientState(0);"
      + "return <Text>{count.toFixed(2)}</Text>}";
    expect(() => transformClientState(code, 'Page.tsx')).toThrow('Page.tsx:1: This client state read');
  });
});
