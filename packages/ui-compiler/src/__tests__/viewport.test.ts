import { Button, Container, Form, Image, List, Panel, Screen, Scroll, Slot, Slider, type ControlProps, type JSX } from '@bedrock-core/ui-runtime';
import { jsx } from '@bedrock-core/ui-runtime/jsx-runtime';
import { describe, expect, it } from 'vitest';
import { compileScreen } from '../compile';
import { compileFormScreen } from '../hosts/form/compile';
import { definition, find, findAll } from '../__fixtures__/helpers';

const compile = (content: () => JSX.Element) => compileFormScreen(() => Screen({ children: content() }), { namespace: 'test', name: 'viewport' });
const button = () => Button({ width: 160, height: 24, flexShrink: 0 });

const spec = { namespace: 'test', name: 'viewport' };
type Layout = ControlProps & { children?: JSX.Node };
const hosts = {
  action: (layout: Layout) => compileFormScreen(() => Screen({ children: Panel(layout) }), spec),
  modal: (layout: Layout) => compileFormScreen(() => Form({ children: Panel({ ...layout,
    children: [...(Array.isArray(layout.children) ? layout.children : [layout.children]), Form.Button({ type: 'submit', position: 'absolute', width: 40, height: 20 })] }) }), spec),
  entity: (layout: Layout) => compileScreen(() => Container({ ...layout, entity: 'test:box' }), spec),
  block: (layout: Layout) => compileScreen(() => Container({ ...layout, block: 'test:box' }), spec),
  virtual: (layout: Layout) => compileScreen(() => Container({ ...layout, virtual: true }), spec),
};

describe.each(Object.entries(hosts))('%s screen viewport', (_name, build) => {
  it('fills both axes by default and honors explicit dimensions per axis', () => {
    expect(definition(build({}).document, 'screen').size).toEqual(['100%', '100%']);
    expect(definition(build({ width: 160 }).document, 'screen').size).toEqual([160, '100%']);
    expect(definition(build({ width: '75%', height: 100 }).document, 'screen').size).toEqual(['75%', 100]);
  });

  it('keeps two shrinkable percentage columns inside a wider client viewport', () => {
    const { document } = build({ flexDirection: 'row', gap: 8, children: [1, 2].map(() =>
      Image({ texture: 'test/icon', width: '70%', height: 24 })) });
    const [, second] = find(document, key => key === 'image_2');
    expect(second.size).toEqual(['50% - 4px', 24]);
    expect(second.offset).toEqual(['50% + 4px', 0]);
  });

  it('carries viewport size limits through to the client', () => {
    const { document } = build({ maxWidth: 450, minHeight: 140 });
    expect(definition(document, 'screen')).toMatchObject({ size: ['100%', '100%'], min_size: [0, 140], max_size: [450, 'default'] });
  });

  it('retains the lower right anchor and the child percentage in the emitted control', () => {
    const { document } = build({ children: Image({ texture: 'test/icon', width: '25%', height: 16,
      position: 'absolute', right: 6, bottom: 8 }) });
    const [, icon] = find(document, key => key === 'image_1');
    expect(icon).toMatchObject({ size: ['25%', 16], offset: [-6, -8], anchor_from: 'bottom_right', anchor_to: 'bottom_right' });
  });

  it('checks the geometry after wrapping or shrinking at the minimum viewport', () => {
    const row = (wrap: 'wrap' | 'nowrap', flexShrink: number): Layout => ({
      flexDirection: 'row', wrap, gap: 8, children: Array.from({ length: 2 },
        () => Image({ texture: 'test/icon', width: 160, height: 24, flexShrink })),
    });
    expect(() => build(row('wrap', 0))).not.toThrow();
    expect(() => build(row('nowrap', 1))).not.toThrow();
    expect(() => build(row('nowrap', 0))).toThrow(/canonical viewport by 8/);
  });
});

describe('native inputs in a growing viewport', () => {
  it.each(['entity', 'block', 'virtual'] as const)('anchors a native %s inventory slot at the lower right', host => {
    const { document } = hosts[host]({ children: Slot({ position: 'absolute', right: 6, bottom: 8 }) });
    const [, slot] = find(document, key => key.startsWith('slot_1@'));
    expect(slot).toMatchObject({ size: [18, 18], anchor_from: 'bottom_right', anchor_to: 'bottom_right', offset: [-6, -8] });
    expect(typeof slot.$slot).toBe('number');
  });

  it('lets the native modal slider use the width granted to its row', () => {
    const { document } = hosts.modal({ children: jsx(() => Slider({ name: 'volume', min: 0, max: 10,
      width: '50%', height: 20, thumbWidth: 8 }), {}) });
    const [, row] = find(document, key => key === 'field_1');
    const [, widget] = find(document, key => key.endsWith('slider_body'));
    expect(row.size).toEqual(['50%', 20]);
    expect(widget.$travel_size).toEqual(['100% - 8px', expect.any(Number)]);
    expect(widget.$bar_size).toEqual(['100%', expect.any(Number)]);
  });
});

describe('action form controls', () => {
  it('uses the available space by default and retains an explicitly sized dialog', () => {
    expect(definition(compile(() => Panel({})).document, 'screen').size).toEqual(['100%', '100%']);
    expect(definition(compile(() => Panel({ width: 180, height: 120 })).document, 'screen').size).toEqual([180, 120]);
  });

  it('gives the reader the remaining width and its button a matching native press area', () => {
    const { document } = compile(() => Panel({ flexDirection: 'row', gap: 4, children: [
      Panel({ width: 96 }), Button({ flexGrow: 1 }),
    ] }));
    const [, reader] = find(document, name => name === 'button_1');
    expect(reader.size).toEqual(['100% - 100px', '100%']);
    expect(reader.offset).toEqual([100, 0]);
    expect(definition(document, 'press_1').size).toEqual(['100%', '100%']);
  });

  it('accepts a second line after wrapping and reports only the unwrapped overflow', () => {
    const row = (wrap: 'wrap' | 'nowrap') => Panel({ flexDirection: 'row', wrap, gap: 8, children: [button(), button()] });
    const { document } = compile(() => row('wrap'));
    const [, second] = find(document, name => name === 'button_2');
    expect(second.offset?.[0]).toBe(0);
    expect(Number(second.offset?.[1])).toBeGreaterThanOrEqual(24);
    expect(() => compile(() => row('nowrap'))).toThrow(/button_2.*canonical viewport by 8/);
  });

  it('fills both list widths with the same button rows and applies scroll padding once', () => {
    const { document } = compile(() => Panel({ width: '30%', height: 60, padding: 2, children:
      Scroll({ width: '100%', height: '100%', children: List({ max: 4, items: ['one'],
        row: () => Panel({ width: '100%', height: 26, children: Button({ width: '100%', height: 26 }) }) }) }) }));

    const buttons = findAll(document, name => /^button_\d+$/.test(name));
    expect(buttons).toHaveLength(8);
    for (const [, control] of buttons) { expect(control.size).toEqual(['100%', 26]); }
    for (const gate of ['scrolls', 'fits']) {
      expect(find(document, name => name === gate)[1].size).toEqual(['100%', '100%']);
    }
  });

  it('checks remaining vertical overflow after wrapping and accepts reachable scroll content', () => {
    const content = () => Panel({ width: '100%', flexDirection: 'row', wrap: 'wrap', gap: 8,
      children: Array.from({ length: 10 }, button) });
    expect(() => compile(content)).toThrow(/canonical viewport/);
    expect(() => compile(() => Panel({ children: Scroll({ width: '100%', height: '100%', children: content() }) }))).not.toThrow();
    expect(() => compile(() => Panel({ children: Image({ width: 400, height: 18, flexShrink: 0 }) }))).toThrow(/canonical viewport/);
  });
});
