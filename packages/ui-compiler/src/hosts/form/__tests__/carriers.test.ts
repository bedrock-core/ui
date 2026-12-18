import { DynamicText } from '../../../__fixtures__/DynamicText';
import type { JSX } from '@bedrock-core/ui-runtime';
import { SCROLL_RESERVE } from '@bedrock-core/ui-runtime/compile';
import { Button, Form, List, Panel, Screen as ScreenRoot, Scroll, Text, useState, Toggle } from '@bedrock-core/ui-runtime';
import { jsx } from '@bedrock-core/ui-runtime/jsx-runtime';
import { describe, expect, it } from 'vitest';
import { eachControl } from '../../../__fixtures__/helpers';
import type { Control, Document } from '../../../jsonui';
import { compileFormScreen } from '../compile';

/**
 * The form's carriers beyond a press: a carried visible on either form host,
 * and live text on the modal's rows. Each is one entry (or row) of the
 * screen's own, read back by a gate or a label the emitter bakes the index
 * into — the compiled shape of [03-ir]'s bool and text carriers.
 */

const gates = (document: Document): Control[] => {
  const found: Control[] = [];

  eachControl(document, (name, control) => {
    if (name.endsWith('_vis')) {
      found.push(control);
    }
  });

  return found;
};

const sourceOf = (document: Document, gate: Control | undefined): Control | undefined => {
  const sourceName = gate?.bindings?.find(binding => binding.source_control_name !== undefined)?.source_control_name;
  let source: Control | undefined;

  eachControl(document, (name, control) => { if (name === sourceName) { source = control; } });

  return source;
};

describe('form text bounds', () => {
  it('sizes a shared live carrier from each mounted text box', () => {
    const compiled = compileFormScreen(() => ScreenRoot({ children: Panel({ width: 200, height: 80, children: [
      DynamicText({ width: 40, maxLength: 40, children: 'Short' }),
      DynamicText({ width: 150, maxLength: 40, children: 'A longer live label' }),
    ] }) }), { namespace: 'bounds', name: 'live' });
    const carrier = compiled.document.text_carrier_1;

    expect(carrier).toMatchObject({ type: 'label', size: ['100%', '100%'], max_size: ['100%', '100%'] });
    const widths: number[] = [];

    eachControl(compiled.document, (name, control) => {
      if (name.startsWith('text_') && control.type === 'stack_panel' && typeof control.size?.[0] === 'number') {
        widths.push(control.size[0]);
      }
    });
    expect(widths).toEqual([40, 150]);
  });

  it('constrains localized baked labels to their authored boxes', () => {
    const compiled = compileFormScreen(() => ScreenRoot({ children: Panel({ width: 100, height: 40,
      children: Text({ width: 60, maxLines: 1, overflow: 'ellipsis', children: { translate: 'config.long-description' } }),
    }) }), { namespace: 'bounds', name: 'localized' });
    const labels: Control[] = [];

    eachControl(compiled.document, (_name, control) => { if (control.type === 'label' && control.localize === true) { labels.push(control); } });
    expect(labels).toHaveLength(1);
    expect(labels[0].max_size).toEqual(labels[0].size);
    expect(labels[0].size?.[0]).toBe(60);
  });
});

describe('carried visible on the action form', () => {
  const Screen = (): JSX.Element => {
    const [open] = useState(true);

    return ScreenRoot({ children: Panel({
      children: [
        Text({ children: 'HEADER' }),
        Panel({ visible: open, children: [Text({ children: 'DETAILS' })] }),
      ],
    }) });
  };

  const compiled = compileFormScreen(Screen, { namespace: 'a', name: 'gated' });

  it('spends one entry on the visible, and records the ordinal for the runtime', () => {
    expect(compiled.entries).toHaveLength(1);
    expect(compiled.entries[0]?.carrier).toBe('bool');
    expect(compiled.snapshot.vis).toHaveLength(1);
  });

  it('wraps the subtree in a gate reading that entry', () => {
    const [gate] = gates(compiled.document);

    expect(gate?.collection_name).toBe('form_buttons');
    expect(gate?.controls?.[0]?.gate).toMatchObject({
      collection_index: 0, visible: '#visible', property_bag: { '#visible': true },
      bindings: [{ binding_type: 'collection', binding_collection_name: 'form_buttons',
        binding_name: "(#form_button_text = 't')", binding_name_override: '#visible', binding_condition: 'always' }],
    });
  });

  it('measures a responsive page against its parent once, keeping the press address separate', () => {
    const Page = (): JSX.Element => ScreenRoot({ children: Panel({ width: '100%', height: '100%', children: [
      Panel({ width: '100%', height: '100%', liveVisible: true, visible: false, children: [
        Button({ width: 16, height: 16, onPress: () => {} }),
      ] }),
    ] }) });
    const page = compileFormScreen(Page, { namespace: 'a', name: 'page' });
    const [wrapper] = gates(page.document);
    const gate = wrapper.controls?.[0]?.gate;

    expect(wrapper.size).toEqual(['100%', '100%']);
    expect(gate).toMatchObject({ size: ['100%', '100%'], collection_index: 1, property_bag: { '#visible': false } });
    expect(Object.values(gate!.controls![0])[0].size).toEqual(['100%', '100%']);
    expect(JSON.stringify(gate?.controls)).toContain('"collection_index":0');
  });

  it('applies parent padding once and keeps a fixed-height row collapsible', () => {
    const Page = (): JSX.Element => ScreenRoot({ children: Panel({ width: '100%', height: '100%', padding: 4, children: [
      Panel({ width: '100%', height: 28, liveVisible: true, children: Text({ children: 'ROW' }) }),
    ] }) });
    const [wrapper] = gates(compileFormScreen(Page, { namespace: 'a', name: 'row' }).document);
    const gate = wrapper.controls?.[0]?.gate;

    expect(wrapper.size).toEqual(['100% - 8px', '100%c']);
    expect(gate?.size).toEqual(['100%', 28]);
    expect(Object.values(gate!.controls![0])[0].size).toEqual(['100%', 28]);
  });

  it('bakes the fingerprint and the baked strings for debug', () => {
    expect(compiled.snapshot.shape).toContain('bool:1');
    expect(compiled.snapshot.texts).toEqual([]);
  });
});

describe('carried visibility in an explicit stack', () => {
  it.each([
    ['column', false], ['column', true], ['row', false], ['row', true],
  ] as const)('lets a %s item and its spacing follow the carrier when baked %s', (direction, initial) => {
    const Screen = (): JSX.Element => {
      const [open] = useState(initial);

      return ScreenRoot({ children: jsx(Panel, {
        width: 100, height: 80,
        children: jsx(Panel, {
          width: 100, height: 80, stack: true, flexDirection: direction, gap: 4,
          children: [
            jsx(Panel, { width: 20, height: 12, visible: open, children: Text({ children: 'A' }) }),
            Text({ width: 20, height: 12, children: 'B' }),
          ],
        }),
      }) });
    };
    const compiled = compileFormScreen(Screen, { namespace: 'a', name: 'stack_visibility' });
    const wrappers = gates(compiled.document);
    const rows: Control[] = [];

    eachControl(compiled.document, (name, control) => {
      if (name.endsWith('_row')) { rows.push(control); }
    });

    expect(compiled.snapshot.vis).toHaveLength(1);
    expect(wrappers).toHaveLength(2);
    for (const wrapper of wrappers) {
      expect(wrapper.collection_name).toBe('form_buttons');
      expect(wrapper.controls?.[0]?.gate).toMatchObject({
        visible: '#visible', property_bag: { '#visible': initial },
      });
      expect(wrapper.controls?.[0]?.gate?.collection_index).toBe(0);
    }
    expect(rows.every(row => row.visible !== false)).toBe(true);
    expect(wrappers[1]?.controls?.[0]?.gate?.size).toEqual(direction === 'column' ? [100, 4] : [4, 80]);
  });
});

const countExpression = (gate: Control | undefined, collection = 'form_buttons', address = 0): string => {
  expect(gate?.collection_index).toBe(address);
  expect(gate?.visible).toBe('#visible');
  expect(gate?.bindings).toEqual([{
    binding_type: 'collection',
    binding_collection_name: collection,
    binding_name: expect.any(String),
    binding_name_override: '#visible',
    binding_condition: 'always',
  }]);

  return gate?.bindings?.[0]?.binding_name ?? '';
};

describe('the list count on the action form', () => {
  const Screen = (): JSX.Element => ScreenRoot({ children: Panel({
    children: [
      List({
        max: 3,
        items: ['alpha', 'beta'],
        row: (item: string | undefined) => DynamicText({ maxLength: 8, children: item ?? '' }),
      }),
    ],
  }) });

  const compiled = compileFormScreen(Screen, { namespace: 'a', name: 'listing' });

  it('spends one int entry on the count, before the rows\' own channels', () => {
    // Document order: the list's int, then the three live row texts.
    expect(compiled.entries.map(entry => entry.carrier)).toEqual(['int', 'text', 'text', 'text']);
    expect(compiled.snapshot.shape).toContain('int:1');
  });

  it('reads the counts for each row directly and seeds the two populated rows', () => {
    const rows: Control[] = [];

    eachControl(compiled.document, (name, control) => {
      if (name.endsWith('_row')) { rows.push(control); }
    });

    const count = (n: number): string => `(#form_button_text = 'n${String(n)}')`;

    expect(rows.map(row => countExpression(row))).toEqual([
      `(${count(1)} or ${count(2)} or ${count(3)})`,
      `(${count(2)} or ${count(3)})`,
      count(3),
    ]);
    expect(rows.map(row => row.property_bag?.['#visible'])).toEqual([true, true, false]);
  });
});

describe('a scroll over a list', () => {
  const Screen = (): JSX.Element => ScreenRoot({ children: Panel({
    children: [
      Scroll({
        width: 60,
        height: 40,
        children: [
          List({
            max: 5,
            items: ['alpha'],
            row: (item: string | undefined) => DynamicText({ maxLength: 6, children: item ?? '' }),
          }),
        ],
      }),
    ],
  }) });

  const compiled = compileFormScreen(Screen, { namespace: 'a', name: 'scrolling' });

  it('takes the list stack as its content, so the extent follows the visible rows', () => {
    // The list itself is the content definition, under the list's own name.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the definition is what the test is about
    const content = compiled.document.list_1 as Control;

    // Not a baked panel: the list itself, a content-sized stack of gates —
    // an invisible child takes no space in a stack, so the scroll reaches
    // exactly as far as the real rows.
    expect(compiled.document.scroll_1_content).toBeUndefined();
    expect(JSON.stringify(compiled.document)).toContain('"$scrolling_content":"a_scrolling.list_1"');
    expect(content.type).toBe('stack_panel');
    // The viewport less what scrolling content gives up beside its track.
    expect(content.size).toEqual([60 - SCROLL_RESERVE, '100%c']);
    // The viewport is the floor: content shorter than it asserts in the client.
    expect(content.min_size).toEqual([60 - SCROLL_RESERVE, 40]);
    expect(content.collection_name).toBe('form_buttons');
    expect(content.controls).toHaveLength(5);
  });

  it('bakes the rows once more across the whole viewport, and lets the count choose', () => {
    let region: Control | undefined;
    let narrow: Control | undefined;
    let wide: Control | undefined;

    eachControl(compiled.document, (name, control) => {
      region ??= name === 'scroll_1' ? control : undefined;
      narrow ??= name === 'list_1' ? control : undefined;
      wide ??= name === 'list_2' ? control : undefined;
    });

    // Two gates on the one entry the list already carries: the scrolling
    // rows while the count runs past what the viewport holds at the full
    // width, the wide rows while it does not — every count in exactly one.
    expect(region?.type).toBe('stack_panel');
    expect(region?.collection_name).toBe('form_buttons');

    const [scrolls, fits] = (region?.controls ?? []).map(entry => Object.values(entry)[0]);
    const scrollsWhen = countExpression(scrolls);
    const fitsWhen = countExpression(fits);

    for (let count = 0; count <= 5; count += 1) {
      const term = `(#form_button_text = 'n${String(count)}')`;

      expect(scrollsWhen.includes(term) !== fitsWhen.includes(term)).toBe(true);
    }

    expect(fitsWhen).toContain("(#form_button_text = 'n0')");
    expect(scrollsWhen).toContain("(#form_button_text = 'n5')");

    // Seeded from the one row the build rendered, which fits.
    expect(scrolls?.property_bag).toEqual({ '#visible': false });
    expect(fits?.property_bag).toEqual({ '#visible': true });

    // The wide rows are the same list again, the whole viewport wide, reading
    // the very entries the narrow rows read: nothing of their own to answer.
    const indices = (control: Control | undefined): number[] => {
      const found: number[] = [];

      eachControl({ namespace: 'a', list: control ?? {} }, (_name, inner) => {
        if (typeof inner.collection_index === 'number') {
          found.push(inner.collection_index);
        }
      });

      return found;
    };

    expect(wide?.size).toEqual([60, '100%c']);
    expect(wide?.controls).toHaveLength(5);
    expect(indices(wide)).toEqual(indices(narrow));
  });

  it('never sizes anything with a binding: that is dead where compiled screens live', () => {
    expect(JSON.stringify(compiled.document)).not.toContain('#size_binding');
  });
});

describe('carriers on the modal', () => {
  it('compares the custom form count row directly after a field', () => {
    const screen = compileFormScreen(() => Form({
      onSubmit: () => undefined,
      children: Panel({ children: [
        jsx(Toggle, { name: 'sound' }),
        List({ max: 1, items: ['alpha'], row: () => Text({ children: 'Item' }) }),
        Form.Button({ type: 'submit', label: 'Save' }),
      ] }),
    }), { namespace: 'a', name: 'modal_list' });
    const rows: Control[] = [];

    eachControl(screen.document, (name, control) => {
      if (name.endsWith('_row')) { rows.push(control); }
    });

    expect(rows).toHaveLength(1);
    expect(countExpression(rows[0], 'custom_form', 1)).toBe("(#custom_text = 'n1')");
  });

  const Screen = (): JSX.Element => {
    const [nick, setNick] = useState('');
    const [open] = useState(true);

    return Form({
      onSubmit: ({ values }): void => { setNick(String(values.nick ?? '')); },
      children: Panel({
        children: [
          jsx(Toggle, { name: 'sound' }),
          DynamicText({ maxLength: 10, children: `saved ${nick}` }),
          Panel({ visible: open, children: [Text({ children: 'EXTRA' })] }),
          Form.Button({ type: 'submit', label: 'Save' }),
        ],
      }),
    });
  };

  const compiled = compileFormScreen(Screen, { namespace: 'a', name: 'modal_carriers' });

  it('rides rows, not entries: the modal keeps form_buttons empty', () => {
    expect(compiled.entries).toHaveLength(0);
    expect(compiled.snapshot.vis).toHaveLength(1);
  });

  it('reads live text out of its custom_form row', () => {
    const json = JSON.stringify(compiled.document);

    expect(json).toContain('"#custom_text"');
    // The live label's index host reads the modal collection, at the row the
    // runtime writes: field row 0, text row 1.
    const hosts: Control[] = [];

    eachControl(compiled.document, (_name, control) => {
      if (control.collection_name === 'custom_form') {
        hosts.push(control);
      }
    });

    const indices = hosts.flatMap(host => host.controls ?? [])
      .map(entry => Object.values(entry)[0]?.collection_index)
      .filter((index): index is number => typeof index === 'number')
      .sort((a, b) => a - b);

    expect(indices).toEqual([0, 1, 2]);
  });

  it('reads the visibility flag directly on the modal stack child', () => {
    const [wrapper] = gates(compiled.document);

    expect(wrapper?.collection_name).toBe('custom_form');
    expect(wrapper?.controls?.[0]?.gate).toMatchObject({
      collection_index: 2, visible: '#visible', property_bag: { '#visible': true },
      bindings: [{ binding_type: 'collection', binding_collection_name: 'custom_form',
        binding_name: "(#custom_text = 't')", binding_name_override: '#visible', binding_condition: 'always' }],
    });
  });

  it('keeps a native toggle outside the visibility row and reads its flag as a boolean', () => {
    const Field = (): JSX.Element => Form({ children: Panel({ children: [
      Panel({ liveVisible: true, visible: false, children: jsx(Toggle, { name: 'sound' }) }),
      Form.Button({ type: 'submit', label: 'Save' }),
    ] }) });
    const modal = compileFormScreen(Field, { namespace: 'a', name: 'modal_toggle' });
    const [wrapper] = gates(modal.document);
    const gate = wrapper?.controls?.[0]?.gate;

    expect(wrapper?.collection_name).toBeUndefined();
    expect(gate?.bindings).toMatchObject([{ binding_type: 'view', source_property_name: '#visible' }]);
    expect(sourceOf(modal.document, gate)).toMatchObject({ bindings: [
      { binding_name: "(#custom_text = 't')", binding_collection_name: 'custom_form', binding_name_override: '#visible' },
    ] });
  });
});

describe('text alignment', () => {
  const Screen = (): JSX.Element => ScreenRoot({ children: Panel({
    width: 120,
    children: [
      Text({ width: 100, textAlign: 'center', children: 'Baked' }),
      DynamicText({ width: 100, textAlign: 'right', maxLength: 8, children: 'Live' }),
    ],
  }) });

  const compiled = compileFormScreen(Screen, { namespace: 'a', name: 'aligned' });

  const labels = (document: Document): Control[] => {
    const found: Control[] = [];

    eachControl(document, (_name, control) => {
      if (control.type === 'label') {
        found.push(control);
      }
    });

    return found;
  };

  it('reaches the baked label and the live carrier alike', () => {
    const alignments = labels(compiled.document).map(label => label.text_alignment);

    expect(alignments).toContain('center');
    expect(alignments).toContain('right');
  });

  it('is part of what the face pass draws', () => {
    expect(labels(compiled.face.document).map(label => label.text_alignment)).toEqual(['center', 'right']);
  });
});
