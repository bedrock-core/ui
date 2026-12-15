import type { JSX } from '@bedrock-core/ui-runtime';
import { Button, compiledValuesOf, Panel, Screen as ScreenRoot, Text, useState } from '@bedrock-core/ui-runtime';
import { buildScreenOnce } from '@bedrock-core/ui-runtime/compile';
import { describe, expect, it, vi } from 'vitest';
import { definition, eachControl } from '../../../__fixtures__/helpers';
import type { Control } from '../../../jsonui';
import { compileFormScreen } from '../compile';

const expectLook = (gate: Control | undefined, address: number | undefined, index: number): void => {
  expect(gate?.collection_index).toBe(address);
  expect(gate?.visible).toBe('#visible');
  expect(gate?.property_bag).toEqual({ '#visible': index === 0 });
  expect(gate?.bindings).toEqual([{
    binding_type: 'collection',
    binding_collection_name: 'form_buttons',
    binding_name: `(#form_button_text = 'k${String(index)}')`,
    binding_name_override: '#visible',
    binding_condition: 'always',
  }]);
};

/**
 * A look that follows state, as the form draws it.
 *
 * A compiled screen writes a texture into JSON UI once, so a button that
 * changes its own background — every toggle, checkbox and radio there is — has
 * to be drawn once per look with the choice carried. The entry says which look
 * is worn; the gates inside the button's own states show that one.
 */
const Toggling = (): JSX.Element => {
  const [on] = useState(true);

  return ScreenRoot({ children: Panel({ children: Button({
    background: on ? 'textures/ui/on' : 'textures/ui/off',
    onPress: () => undefined,
    children: Text({ children: 'flip' }),
  }) }) });
};

/** A segment of a chooser: the texture holds still and the caption does not. */
const Captioned = (): JSX.Element => {
  const [on] = useState(true);

  return ScreenRoot({ children: Panel({ children: Button({
    background: 'textures/ui/segment',
    onPress: () => undefined,
    children: Text({ color: on ? [1, 1, 1] : [0, 0, 0], children: 'A' }),
  }) }) });
};

/** A panel whose background follows state, holding something that does not. */
const Painted = (): JSX.Element => {
  const [on] = useState(true);

  return ScreenRoot({ children: Panel({ children: Panel({
    background: on ? 'textures/ui/on' : 'textures/ui/off',
    children: Text({ children: 'inside' }),
  }) }) });
};

/** A hugging press, as `<Trans>` draws a link: its face is shared without its children. */
const Hugging = (): JSX.Element => {
  const [on] = useState(true);

  return ScreenRoot({ children: Panel({ children: [
    Button({ hug: true, background: 'textures/ui/link', onPress: () => undefined, children: Text({ children: 'read this' }) }),
    Button({
      background: on ? 'textures/ui/on' : 'textures/ui/off',
      onPress: () => undefined,
      children: Text({ children: 'flip' }),
    }),
  ] }) });
};

describe('every face a press names', () => {
  it('is one the build emitted', () => {
    const compiled = compileFormScreen(Hugging, { namespace: 'demo', name: 'hugging' });
    const named = new Set<string>();

    eachControl(compiled.document, (name) => {
      const [, reference] = name.split('@');

      if (reference?.startsWith(`${compiled.facesNamespace}.`) === true) {
        named.add(reference.slice(compiled.facesNamespace.length + 1));
      }
    });

    expect(named.size).toBeGreaterThan(0);
    expect([...named].filter(face => compiled.faces[face] === undefined)).toEqual([]);
  });
});

describe('a button whose look follows state', () => {
  const compiled = compileFormScreen(Toggling, { namespace: 'demo', name: 'toggling' });

  it('spends one entry on which look is worn', () => {
    const looks = compiled.entries.filter(entry => entry.carrier === 'enum');

    expect(looks).toHaveLength(1);
    expect(looks[0]?.length).toBe(2);
  });

  it('selects every button face directly from the look entry and keeps the button as the press target', () => {
    const states = definition(compiled.document, 'press_1_states');
    const disabled = definition(compiled.document, 'press_1').controls?.[1]?.disabled;
    const address = compiled.entries.find(entry => entry.carrier === 'enum')?.entry;

    expect(states.bindings).toEqual([{ binding_type: 'collection_details', binding_collection_name: 'form_buttons' }]);
    const [rest, hover, pressed] = states.controls ?? [];

    for (const stack of [rest?.default, hover?.hover, pressed?.pressed, disabled?.controls?.[0]?.face]) {
      expect(stack).toMatchObject({ type: 'stack_panel', collection_name: 'form_buttons' });
      expect(stack?.controls).toHaveLength(2);
      expectLook(stack?.controls?.[0]?.look_0, address, 0);
      expectLook(stack?.controls?.[1]?.look_1, address, 1);
    }
  });

  it('records the looks so a render at runtime names the same one', () => {
    const [table] = compiled.snapshot.looks ?? [];

    expect(table?.props.map(read => read.prop)).toContain('background');
    expect(table?.combinations).toHaveLength(2);
    expect(table?.combinations[0]).toContain('textures/ui/on');
    expect(table?.combinations[1]).toContain('textures/ui/off');
  });

  it('draws the caption each look wears, not only the texture', () => {
    const compiled = compileFormScreen(Captioned, { namespace: 'demo', name: 'captioned' });
    const colours = Object.entries(compiled.faces)
      .filter(([name]) => name.endsWith('_content'))
      .map(([, face]) => face.controls?.[0]?.['c0']?.color);

    expect(colours).toEqual([[1, 1, 1], [0, 0, 0]]);
  });

  it('answers with the look the render is wearing', () => {
    const { values } = compiledValuesOf(buildScreenOnce(Toggling), compiled.snapshot);

    // The build's own look, since the render starts from the same state.
    expect(values).toContain('k0');
  });
});

describe('any other element whose look follows state', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const compiled = compileFormScreen(Painted, { namespace: 'demo', name: 'painted' });
  const warned = warn.mock.calls.map(([message]) => String(message));

  warn.mockRestore();

  it('is carried rather than reported', () => {
    expect(warned.filter(message => message.includes('baked prop'))).toEqual([]);
    expect(compiled.entries.filter(entry => entry.carrier === 'enum').map(entry => entry.length)).toEqual([2]);
  });

  it('is drawn once per look, each gated on its entry, with its children drawn once', () => {
    const address = compiled.entries.find(entry => entry.carrier === 'enum')?.entry;
    let gates = 0;
    let inside = 0;

    eachControl(compiled.document, (name, control) => {
      if (name.endsWith('_look')) {
        expect(control.collection_name).toBe('form_buttons');
        expectLook(control.controls?.[0]?.gate, address, gates);
        gates += 1;
      }

      if (control.text === 'inside') {
        inside += 1;
      }
    });

    expect(gates).toBe(2);
    expect(inside).toBe(1);
  });

  it('answers with the look the render is wearing', () => {
    const { values } = compiledValuesOf(buildScreenOnce(Painted), compiled.snapshot);

    expect(values).toContain('k0');
  });
});

