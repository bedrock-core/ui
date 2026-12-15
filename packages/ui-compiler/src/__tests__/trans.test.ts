import type { FunctionComponent, JSX } from '@bedrock-core/ui-runtime';
import { Button, Panel, Screen as ScreenRoot, Text, Trans } from '@bedrock-core/ui-runtime';
import { createStackNavigator, createStaticNavigation, Link } from '@bedrock-core/navigation';
import { setBuildLocales } from '@bedrock-core/ui-runtime/compile';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONTENT_LAYER } from '../faces';
import { compileFormScreen, type CompiledFormScreen } from '../hosts/form/compile';
import type { Control } from '../jsonui';
import { eachControl } from '../__fixtures__/helpers';

const lazy = (type: unknown, props: Record<string, unknown>): JSX.Element => ({ type: type as FunctionComponent, props });

const tables = {
  en_US: { 'a.help': 'See <shop>the shop</shop> or <rules>the rules</rules>.' },
  es_ES: { 'a.help': 'Lee <rules>las reglas</rules> o mira <shop>la tienda</shop>.' },
};

const screenWith = (components: Record<string, JSX.Element>, root: Record<string, unknown> = { static: true }): FunctionComponent =>
  (): JSX.Element => ScreenRoot({ ...root, children: Panel({ width: 300, children: Trans({ i18nKey: 'a.help', width: '100%', components }) }) });

const links = {
  shop: lazy(Link, { to: 'shop', background: 'link', backgroundHover: 'link_hover' }),
  rules: lazy(Link, { to: 'rules', replace: true, background: 'link', backgroundHover: 'link_hover' }),
};

/** Every control of a document that matches. */
const controls = (screen: CompiledFormScreen, match: (control: Control) => boolean): Control[] => {
  const found: Control[] = [];

  eachControl(screen.document, (_name, control) => {
    if (match(control)) {
      found.push(control);
    }
  });

  return found;
};

describe('compiling a Trans', () => {
  beforeEach(() => {
    setBuildLocales({ defaultLocale: 'en_US', tables });
  });

  afterEach(() => {
    setBuildLocales(undefined);
  });

  it('reads its key in every language and writes each piece under a minted key', () => {
    const compiled = compileFormScreen(screenWith(links), { namespace: 'a', name: 'help' });

    expect(Object.values(compiled.lang.en_US ?? {})).toEqual(expect.arrayContaining(['See ', 'the shop', ' or ', 'the rules', '.']));
    expect(Object.values(compiled.lang.es_ES ?? {})).toEqual(expect.arrayContaining(['Lee ', 'las reglas', ' o mira ', 'la tienda', '.']));
    expect(Object.keys(compiled.lang.en_US ?? {}).every(key => key.startsWith('core.text.'))).toBe(true);
  });

  it('draws a press as a panel as big as its text, with the press sized to it', () => {
    const compiled = compileFormScreen(screenWith(links), { namespace: 'a', name: 'help' });
    const pieces = controls(compiled, control => JSON.stringify(control.size) === JSON.stringify(['100%cm', '100%cm']));

    // A language that orders the links the other way needs a piece for each order on the line.
    expect(pieces.length).toBeGreaterThanOrEqual(2);

    for (const piece of pieces) {
      const press = (piece.controls ?? []).map(entry => Object.values(entry)[0]).find(control => control?.collection_name !== undefined);

      expect(press?.size).toEqual(['100%sm', '100%sm']);
    }
  });

  it('draws a press\'s text above its face, at the layer a button\'s caption is drawn at', () => {
    const compiled = compileFormScreen(screenWith(links), { namespace: 'a', name: 'help' });
    const pieces = controls(compiled, control => JSON.stringify(control.size) === JSON.stringify(['100%cm', '100%cm']));

    for (const piece of pieces) {
      const children = (piece.controls ?? []).map(entry => Object.values(entry)[0]);
      const press = children.find(control => control?.collection_name !== undefined);
      const text = children.find(control => control !== press);

      expect(press?.layer).toBe(1);
      expect(text?.layer).toBe(CONTENT_LAYER);
    }
  });

  it('keeps a screen of links static, carrying no layout for a runtime render', () => {
    const compiled = compileFormScreen(screenWith(links), { namespace: 'a', name: 'help' });

    expect(compiled.table?.actions).toEqual(expect.arrayContaining([{ to: 'a:shop' }, { to: 'a:rules', replace: true }]));
    expect(compiled.snapshot.trans).toBeUndefined();
  });

  it('keeps both translated destinations inline across the column widths', () => {
    const Responsive = (): JSX.Element => ScreenRoot({ children: Panel({ stack: true, paddingRight: 220,
      children: Trans({ responsive: true, width: '100%', i18nKey: 'a.help', components: links }),
    }) });
    const compiled = compileFormScreen(Responsive, { namespace: 'a', name: 'responsive_links' });
    const [paragraph] = controls(compiled, node => node.controls?.some(entry => 'wrap_0' in entry) === true);
    const variants = paragraph?.controls?.map(entry => Object.values(entry)[0]) ?? [];
    expect(variants.length).toBeGreaterThan(1);
    expect(paragraph.size).toEqual(['100% - 220px', '100%cm']);

    // Sample the emitted clip geometry at every integer column width through the wide layout.
    function heightAt(control: Control, width: number): number {
      const size = Array.isArray(control.size) ? control.size[1] : undefined;
      const value = typeof size === 'number' ? size : String(size).replace(' - ', ' + -').split(' + ').map(term =>
        Number.parseFloat(term) * (term.endsWith('%x') ? width / 100 : 1)).reduce((left, right) => left + right);
      return Math.max(0, Math.min(Number(control.max_size?.[1]), value));
    }

    for (let width = 100; width <= 400; width++) {
      const visible = variants.filter(variant => heightAt(variant, width) > 0
        && (!variant.controls?.[0]?.lines || heightAt(variant.controls[0].lines, width) > 0));
      expect(visible).toHaveLength(1);
      expect(heightAt(visible[0], width)).toBe(Math.max(...variants.map(variant => heightAt(variant, width))));
    }
    expect(variants.at(-1)?.max_size?.[1]).toBe(10);
    for (const variant of variants) {
      const pieces = JSON.stringify(variant);
      for (const [locale, words] of Object.entries({ en_US: ['shop', 'rules'], es_ES: ['reglas', 'tienda'] })) {
        const keys = Object.entries(compiled.lang[locale] ?? {}).filter(([key]) => pieces.includes(key));
        for (const word of words) { expect(keys.some(([, value]) => value.includes(word))).toBe(true); }
      }
      expect(pieces).toContain('100%sm');
    }
    expect(compiled.table?.actions).toEqual(expect.arrayContaining([{ to: 'a:shop' }, { to: 'a:rules', replace: true }]));
  });

  it('records its layout when a press runs a handler, so the runtime draws the same entries', () => {
    const handlers = {
      shop: lazy(Button, { onPress: () => undefined }),
      rules: lazy(Button, { onPress: () => undefined }),
    };
    const compiled = compileFormScreen(screenWith(handlers, {}), { namespace: 'a', name: 'scripted' });
    const [record] = compiled.snapshot.trans ?? [];
    const presses = record?.l.flat().filter(piece => piece.c.length > 0) ?? [];

    expect(compiled.table).toBeUndefined();
    expect(presses.length).toBe(compiled.entries.length);
  });

  it('styles a piece with the color of the Text its tag names', () => {
    setBuildLocales({ defaultLocale: 'en_US', tables: { en_US: { 'a.help': 'a <gold>gold</gold> word' } } });

    const compiled = compileFormScreen(screenWith({ gold: lazy(Text, { color: [1, 0.8, 0] }) }), { namespace: 'a', name: 'styled' });
    const colored = controls(compiled, control => control.type === 'label' && JSON.stringify(control.color) === JSON.stringify([1, 0.8, 0]));

    expect(colored).toHaveLength(1);
  });

  it('keeps translated resident links native and sizes their input to the client text', () => {
    const First = (): JSX.Element => Trans({ width: 160,
      translations: { en_US: 'Read <chapter>Next</chapter>.', es_ES: 'Lee <chapter>Siguiente capitulo</chapter>.' },
      components: { chapter: lazy(Link, { screen: 'second', background: 'native_link' }) },
    });
    const Second = (): JSX.Element => Link({ action: { type: 'GO_BACK' }, width: 60, height: 20,
      children: Text({ children: 'Back' }),
    });
    const stack = createStackNavigator({ id: 'guide', screenOptions: { headerShown: false }, screens: { first: First, second: Second } });
    const Navigation = createStaticNavigation(stack);
    const compiled = compileFormScreen(() => ScreenRoot({ children: Panel({ width: 180, height: 90, children: lazy(Navigation, {}) }) }), {
      namespace: 'a', name: 'translated_guide', testMetadata: true,
    });
    const inline = controls(compiled, control => control.type === 'toggle' && control.toggle_group_forced_index === 1
      && control.focus_enabled !== false);
    const glyphBoxes = controls(compiled, control => control.type === 'panel'
      && JSON.stringify(control.size) === JSON.stringify(['100%sm', '100%sm']));

    expect(compiled.entries.length).toBeGreaterThanOrEqual(1);
    expect(inline.length).toBeGreaterThan(0);
    expect(inline.every(control => JSON.stringify(control.size) === JSON.stringify(['100%', '100%']))).toBe(true);
    expect(glyphBoxes.length).toBeGreaterThan(0);
    expect(inline[0]?.toggle_group_forced_index).toBe(1);
    expect(inline[0]?.button_mappings?.some(mapping => mapping.to_button_id === 'button.form_button_click')).toBe(false);
    expect(compiled.testMetadata?.controls.filter(control => control.interaction === 'local-toggle').length).toBeGreaterThanOrEqual(2);
    expect(Object.values(compiled.lang.en_US ?? {})).toContain('Next');
    expect(Object.values(compiled.lang.es_ES ?? {})).toContain('Siguiente capitulo');
    const faces = controls(compiled, control => control.controls?.some(child => child.bg?.texture === 'native_link') === true);

    expect(faces.length).toBeGreaterThan(0);
    expect(faces.every(face => JSON.stringify(face.size) === JSON.stringify(['100%', '100%']))).toBe(true);
  });

  it('refuses a component that is neither a style nor a press', () => {
    setBuildLocales({ defaultLocale: 'en_US', tables: { en_US: { 'a.help': 'a <box>boxed</box> word' } } });

    expect(() => compileFormScreen(screenWith({ box: lazy(Panel, {}) }), { namespace: 'a', name: 'boxed' })).toThrow(/neither|<Text>/);
  });

  it.each([
    [{}, 10],
    [{ height: 24 }, 24],
    [{ height: 96 }, 96],
    [{ aspectRatio: 2 }, 40],
    [{ aspectRatio: 2, height: 24 }, 24],
    [{ aspectRatio: 0 }, 10],
    [{ aspectRatio: -1 }, 10],
  ])('preserves composed height for %j', (layout, height) => {
    const Sized = (): JSX.Element => ScreenRoot({ children: Panel({ width: 100, height: 200,
      children: Trans({ translations: { en_US: 'A' }, width: 80, background: 'subject', ...layout }),
    }) });
    const compiled = compileFormScreen(Sized, { namespace: 'a', name: 'sized_trans' });
    const [subject] = compiled.face.root.children;

    expect(subject?.rect).toMatchObject({ width: 80, height });
  });
});
