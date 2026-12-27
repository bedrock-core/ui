import type { JSX } from '@bedrock-core/ui-runtime';
import { Form, Panel, Text, Dropdown, Input, Option, Select, Slider, Toggle } from '@bedrock-core/ui-runtime';
import type { FunctionComponent } from '@bedrock-core/ui-runtime';
import { jsx } from '@bedrock-core/ui-runtime/jsx-runtime';
import { describe, expect, it } from 'vitest';
import { drawnFace, eachControl } from '../../../__fixtures__/helpers';
import type { Control } from '../../../jsonui';
import { compileFormScreen } from '../compile';
import sliderTemplates from '../../../support/templates/slider';
import type { TemplateControl } from '../../../support/types';

/**
 * A compiled modal: one native field, and everything around it drawn by the pack.
 *
 * The split is the whole design. A `ModalFormData` row is instantiated by
 * vanilla's `collection_panel` factory and the widget inside it is the
 * engine's, so a compiled screen lays a field out but does not draw it. The
 * submit button is the opposite — not native at all, no `formValues` slot, and
 * the engine will not draw it — so the pack must.
 */
const Settings = (): JSX.Element => Form({
  children: Panel({
    padding: 6,
    gap: 4,
    children: [
      Text({ children: '§fSETTINGS' }),
      jsx(Toggle, { name: 'sound', defaultValue: true }),
      Form.Button({ type: 'submit', label: 'Save' }),
    ],
  }),
});

describe('compiling a modal screen', () => {
  const compiled = compileFormScreen(Settings, { namespace: 'drav0011_shop', name: 'settings' });

  it('draws the numeric slider value above every track and thumb face', () => {
    const slider = sliderTemplates['core_ui_form_components.slider_control']().control;
    const label = sliderTemplates['core_ui_form_components.slider_value_label']().control;
    const paintedLayers = (control: TemplateControl, inherited = 0): number[] => {
      const layer = inherited + (typeof control.layer === 'number' ? control.layer : 0);

      return [
        ...(control.type === 'image' ? [layer] : []),
        ...(control.controls ?? []).flatMap(entry => Object.values(entry)
          .flatMap(child => child ? paintedLayers(child, layer) : [])),
      ];
    };

    expect(label.layer).toBeGreaterThan(Math.max(...paintedLayers(slider)));
  });

  it('requires exactly one submit and at most one exit button', () => {
    for (const [kinds, message] of [
      [[], /exactly one.*submit/],
      [['submit', 'submit'], /at most ONE.*submit/],
      [['submit', 'exit', 'exit'], /at most ONE.*exit/],
    ] as const) {
      const Invalid = (): JSX.Element => Form({ children: Panel({
        children: kinds.map(type => Form.Button({ type })),
      }) });

      expect(() => compileFormScreen(Invalid, { namespace: 'a', name: 'invalid_buttons' })).toThrow(message);
    }
  });

  it('mounts slider geometry and native state textures directly on the allocated row', () => {
    const Styled = (): JSX.Element => Form({ children: Panel({ width: 240, height: 160, children: [
      jsx(Slider as unknown as FunctionComponent, { name: 'amount', min: 0, max: 10, width: 160, height: 24,
        trackHeight: 6, thumbWidth: 24, thumbHeight: 12, background: 'track', backgroundHover: 'track-hover',
        progress: 'progress', progressHover: 'progress-hover', thumb: 'thumb', thumbHover: 'thumb-hover',
        thumbPressed: 'thumb-pressed', thumbLocked: 'thumb-locked' }),
      Form.Button({ type: 'submit' }),
    ] }) });
    const result = compileFormScreen(Styled, { namespace: 'a', name: 'slider_style' });
    const mounts: Control[] = [];

    eachControl(result.document, (name, control) => {
      if (name === 'field@core_ui_form_components.slider_body') { mounts.push(control); }
    });

    expect(mounts).toHaveLength(1);
    expect(mounts[0]).toMatchObject({ collection_index: 0, $travel_size: [136, 12], $bar_size: [160, 6], $thumb_size: [24, 12],
      $track: 'track', $track_hover: 'track-hover', $progress: 'progress', $progress_hover: 'progress-hover',
      $thumb: 'thumb', $thumb_hover: 'thumb-hover', $thumb_pressed: 'thumb-pressed', $thumb_locked: 'thumb-locked' });
    expect(JSON.stringify(result.document)).not.toContain('live_slider');
    expect(sliderTemplates['core_ui_form_components.slider_control']().control.bindings).toContainEqual({
      binding_type: 'collection_details', binding_collection_name: 'custom_form',
    });
  });

  it('initializes fractional caption properties and mounts the authored value definition', () => {
    const Fractional = (): JSX.Element => Form({ children: Panel({ width: 200, height: 100, children: [
      jsx(Slider as unknown as FunctionComponent, { name: 'rate', min: 0, max: 1, step: 0.01, defaultValue: 0.05, width: 180, height: 20 }),
      Form.Button({ type: 'submit' }),
    ] }) });
    const result = compileFormScreen(Fractional, { namespace: 'a', name: 'fractional_slider' });

    expect(result.document['slider_value_0']).toMatchObject({ controls: [
      { 'shown@core_ui_form_components.slider_value_label': {
        property_bag: { '#raw': '', '#shown': '', '#whole': 0, '#digit_0': 0, '#negative': 0 },
      } },
      { opening: { controls: [{ cell: { collection_index: 1 } }] } },
    ] });
    const mounts: Control[] = [];
    eachControl(result.document, (name, control) => {
      if (name === 'field@core_ui_form_components.slider_body') { mounts.push(control); }
    });
    expect(mounts[0]?.$value_content).toBe('a_fractional_slider.slider_value_0');
  });

  it('preserves native input typography and independent value and placeholder positions', () => {
    const Styled = (): JSX.Element => Form({ children: Panel({ width: 240, height: 160, children: [
      jsx(Input as unknown as FunctionComponent, { name: 'text', width: 160, height: 24,
        font: 'minecraftTen', scale: 0.75, textOffsetX: 12, textOffsetY: 3,
        placeholderOffsetX: 5, placeholderOffsetY: -2, background: 'rest',
        backgroundHover: 'over', backgroundPressed: 'focus', backgroundLocked: 'locked' }),
      Form.Button({ type: 'submit' }),
    ] }) });
    const fields: Control[] = [];

    eachControl(compileFormScreen(Styled, { namespace: 'a', name: 'input_style' }).document, (name, control) => {
      if (name === 'field@core_ui_form_components.input') { fields.push(control); }
    });

    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ $scale: 1.5, $value_font_type: 'MinecraftTen', $value_offset: [12, 3],
      $placeholder_font_type: 'MinecraftTen', $placeholder_scale: 1.5, $placeholder_offset: [5, -2],
      $static_texture: 'rest', $hover_texture: 'over', $pressed_texture: 'focus', $locked_texture: 'locked' });
  });

  it('passes the closed dropdown label font, scale, colour and position to its native mount', () => {
    const Styled = (): JSX.Element => Form({ children: Panel({ width: 240, height: 160, children: [
      jsx(Dropdown as unknown as FunctionComponent, { name: 'choice', width: 160, height: 24,
        currentFont: 'minecraftTen', currentScale: 0.75, currentColor: '§e', currentInsetX: 12, currentInsetY: 3,
        background: 'rest', backgroundHover: 'over', backgroundPressed: 'open', backgroundLocked: 'locked',
        children: [Option({ value: 'a', label: '123' })] }),
      Form.Button({ type: 'submit' }),
    ] }) });
    const result = compileFormScreen(Styled, { namespace: 'a', name: 'closed_label' });
    const fields: Control[] = [];

    eachControl(result.document, (name, control) => {
      if (name === 'field@core_ui_form_components.dropdown') { fields.push(control); }
    });

    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ $current_font_type: 'MinecraftTen', $current_font_scale: 1.5,
      $current_color: [1, 1, 0x55 / 255], $current_offset: [12, 3],
      $static_texture: 'rest', $hover_texture: 'over', $pressed_texture: 'open', $locked_texture: 'locked' });
  });

  it('refuses a closed dropdown colour the label cannot take as its own', () => {
    const Styled = (): JSX.Element => Form({ children: Panel({ width: 240, height: 160, children: [
      jsx(Dropdown as unknown as FunctionComponent, { name: 'choice', width: 160, height: 24, currentColor: '§l§0',
        children: [Option({ value: 'a', label: 'A' })] }),
      Form.Button({ type: 'submit' }),
    ] }) });

    expect(() => compileFormScreen(Styled, { namespace: 'a', name: 'closed_code' })).toThrow(/one color code/);
  });

  it('compiles a lowered field', () => {
    expect(compiled.namespace).toBe('drav0011_shop_settings');
    expect(compiled.title).toContain('drav0011_shop_settings');
  });

  it('places each field itself, with the row it was compiled against', () => {
    // A control the pack places owns a collection entry when it carries a
    // literal
    // `collection_index` under a host declaring the collection. That is what
    // lets a compiled screen put a field where the LAYOUT says instead of where
    // a generator would stack it — and it costs one control per field the
    // screen has, rather than the factory's machinery over the collection.
    const hosts: Control[] = [];

    eachControl(compiled.document, (_name, control) => {
      if (control.collection_name === 'custom_form') {
        hosts.push(control);
      }
    });

    expect(hosts).toHaveLength(1);

    const [host] = hosts;
    const [mounted] = host?.controls ?? [];
    const [name, child] = Object.entries(mounted ?? {})[0] ?? [];

    // The pack's own toggle, which takes its faces from the definition rather
    // than decoding them from a payload a compiled screen does not send. The
    // kinds without such a twin mount vanilla's row control instead.
    expect(name).toContain('@core_ui_form_components.toggle');
    expect(child?.collection_index).toBe(0);
  });

  it('pins a disabled field, which the row would report enabled', () => {
    // `ModalFormData` has no disabled field, so the widget would take input
    // whatever the author said; the mount carries the author's word instead.
    const Locked = (): JSX.Element => Form({
      children: Panel({
        children: [
          jsx(Toggle, { name: 'open' }),
          jsx(Toggle, { name: 'shut', enabled: false }),
          Form.Button({ type: 'submit' }),
        ],
      }),
    });
    const locked = compileFormScreen(Locked, { namespace: 'demo', name: 'locked' });
    const pinned: unknown[] = [];

    eachControl(locked.document, (name, control) => {
      if (name === 'field@core_ui_form_components.toggle') {
        pinned.push(control['$field_enabled']);
      }
    });

    expect(pinned).toEqual([undefined, false]);
  });

  it('numbers rows the way the runtime writes them', () => {
    // One numbering, shared: the index baked here is the index the presenter
    // writes the row at and the slot `formValues` answers in.
    const Ordered = (): JSX.Element => Form({
      children: Panel({
        children: [
          Text({ children: 'heading' }),
          jsx(Toggle, { name: 'a' }),
          jsx(Toggle, { name: 'b' }),
          Form.Button({ type: 'submit', label: 'Save' }),
        ],
      }),
    });

    const indices: number[] = [];

    eachControl(compileFormScreen(Ordered, { namespace: 'a', name: 'ordered' }).document, (_name, control) => {
      for (const entry of control.controls ?? []) {
        const [child] = Object.values(entry);

        if (typeof child?.collection_index === 'number') {
          indices.push(child.collection_index);
        }
      }
    });

    // Static decoration takes no row, so the two toggles are 0 and 1.
    expect(indices.sort()).toEqual([0, 1]);
  });

  it('draws the submit button itself, routed to the modal submit', () => {
    // Named from the interpreter's own `flow_button`, which routes here — not
    // guessed at.
    const json = JSON.stringify(compiled.document);

    expect(json).toContain('button.submit_custom_form');
    expect(json).not.toContain('button.form_button_click');
  });

  it('puts the submit caption inside each state face', () => {
    const buttons: Control[] = [];

    eachControl(compiled.document, (_name, control) => {
      if (control.button_mappings?.some(mapping => mapping.to_button_id === 'button.submit_custom_form') === true) {
        buttons.push(control);
      }
    });

    const [button] = buttons;

    expect(button).toBeDefined();

    const states = (button?.controls ?? []).map(entry => Object.keys(entry)[0] ?? '');

    expect(states.map(state => state.split('@')[0])).toEqual(['default', 'hover', 'pressed', 'locked']);

    for (const state of states) {
      // A button draws the child its `*_control` names and nothing else of its
      // own, so each state is a shared face with the caption inside it.
      const face = drawnFace(compiled.faces, state.split('.')[1] ?? '');

      expect(face.controls?.map(child => Object.keys(child)[0])?.[1]).toMatch(/^caption@/);
    }
  });

  it('routes an exit button to the engine close instead of the submit', () => {
    const WithExit = (): JSX.Element => Form({
      children: Panel({
        children: [
          Form.Button({ type: 'submit', label: 'Save' }),
          Form.Button({ type: 'exit', label: 'Close' }),
        ],
      }),
    });

    const json = JSON.stringify(compileFormScreen(WithExit, { namespace: 'a', name: 'exiting' }).document);

    expect(json).toContain('button.submit_custom_form');
    expect(json).toContain('button.menu_exit');
  });

  it('hangs one popup router at the root per dropdown, with the cell baked in', () => {
    // The interpreted overlay's factory cannot pass per-row $variables and a
    // compiled row has no payload to decode them from, so the compiled screen
    // carries its own router per dropdown — outside the cell, because the one
    // attempt to mount it inside the native dropdown's subtree crashed the
    // client.
    const Choosing = (): JSX.Element => Form({
      children: Panel({
        width: 320,
        children: [
          jsx(Toggle, { name: 'sound' }),
          jsx(Dropdown as unknown as FunctionComponent, {
            name: 'mode',
            popupBackground: 'mine/popup',
            children: [
              Option({ value: 'easy', label: 'Easy' }),
              Option({ value: 'hard', label: 'Hard' }),
            ],
          }),
          Form.Button({ type: 'submit', label: 'Save' }),
        ],
      }),
    });

    const { document } = compileFormScreen(Choosing, { namespace: 'a', name: 'choosing' });
    const routers: Control[] = [];

    eachControl(document, (_name, control) => {
      for (const entry of control.controls ?? []) {
        const [name, child] = Object.entries(entry)[0] ?? [];

        if (name?.includes('dropdown_popup_router') === true && child !== undefined) {
          routers.push(child);
        }
      }
    });

    expect(routers).toHaveLength(1);

    const [router] = routers;

    // The dropdown is row 1 (the toggle is row 0), and the router reads that
    // row's open-state channel — the only gate a compiled row can offer.
    expect(router?.collection_index).toBe(1);
    expect(router?.$compiled).toBe(true);
    expect(router?.$popup_texture).toBe('mine/popup');
    expect(Array.isArray(router?.$popup_size)).toBe(true);

    // The routers hang in a host named after the screen, which every dropdown
    // of the screen names as its popup area — resolvable wherever the screen
    // is mounted, unlike the library container's host.
    const screen = document['screen'];
    const entries = typeof screen === 'object' && 'controls' in screen ? screen.controls ?? [] : [];

    expect(entries.some(entry => 'a_choosing_popups' in entry)).toBe(true);
  });

  it('takes the faces of a field from the author, never from the library', () => {
    // The base ships `unstyled` and nothing else. A texture on a compiled
    // screen is one the author wrote, exactly as a `Button`'s face is — a style
    // package is an author with opinions, not a thing the library knows about.
    const Styled = (): JSX.Element => Form({
      children: Panel({
        children: [
          jsx(Toggle, { name: 'a', background: 'mine/off', checkedBackground: 'mine/on' }),
          Form.Button({ type: 'submit', label: 'Save' }),
        ],
      }),
    });

    const json = JSON.stringify(compileFormScreen(Styled, { namespace: 'a', name: 'styled' }).document);

    expect(json).toContain('mine/off');
    expect(json).toContain('mine/on');
    expect(json).not.toContain('ore-styled');
  });
});

describe('authored modal control restrictions', () => {
  const named = (document: Record<string, unknown>, wanted: (name: string) => boolean): Control[] => {
    const found: Control[] = [];

    eachControl(document as Parameters<typeof eachControl>[0], (name, control) => {
      if (wanted(name)) { found.push(control); }
    });

    return found;
  };

  for (const multiple of [false, true]) {
    for (const restriction of [{ visible: false }, { display: 'none' as const }, { enabled: false }]) {
      it(`preserves option indices for ${multiple ? 'multiple' : 'single'} selection with ${JSON.stringify(restriction)}`, () => {
        const Screen = (): JSX.Element => Form({ children: Panel({ width: 240, children: [
          jsx(Toggle, { name: 'before' }),
          jsx(Select, { name: 'choice', multiple, width: 150, flexDirection: 'row',
            children: [
              Option({ value: 'a', label: 'A', width: 40, height: 20 }),
              Option({ value: 'b', label: 'B', width: 40, height: 20, ...restriction }),
              Option({ value: 'c', label: 'C', width: 40, height: 20 }),
            ] }),
          jsx(Toggle, { name: 'after' }),
          Form.Button({ type: 'submit' }),
        ] }) });
        const result = compileFormScreen(Screen, { namespace: 'a', name: 'restricted_options' });
        const hidden = 'visible' in restriction || 'display' in restriction;

        for (const document of [result.document, result.face.document]) {
          expect(named(document, name => /^option_\d+$/.test(name)).map(row => row.visible))
            .toEqual([undefined, hidden ? false : undefined, undefined]);
        }

        const toggles = named(result.document, name => name === (multiple
          ? 'toggle@core_ui_form_components.toggle' : 'toggle@core_ui_form_components.compiled_option_toggle'));

        expect(toggles).toHaveLength(3);
        expect(toggles.map(toggle => toggle.$field_enabled)).toEqual([undefined, 'enabled' in restriction ? false : undefined, undefined]);
        expect(multiple ? toggles.map(toggle => toggle.collection_index) : named(result.document, name => name === 'row').map(row => row.collection_index))
          .toEqual(multiple ? [1, 2, 3] : [0, 1, 2]);
        expect(named(result.document, name => name === 'field@core_ui_form_components.toggle').map(field => field.collection_index))
          .toEqual([0, multiple ? 4 : 2]);
      });
    }

    it(`keeps all ${multiple ? 'multiple' : 'single'} options disabled when the group is disabled`, () => {
      const Screen = (): JSX.Element => Form({ children: Panel({ children: [
        jsx(Select, { name: 'choice', multiple, enabled: false, children: [
          Option({ value: 'a', label: 'A', enabled: true }), Option({ value: 'b', label: 'B', enabled: false }),
        ] }),
        Form.Button({ type: 'submit' }),
      ] }) });
      const result = compileFormScreen(Screen, { namespace: 'a', name: 'disabled_group' });

      expect(named(result.document, name => name.startsWith('toggle@')).map(toggle => toggle.$field_enabled)).toEqual([false, false]);
    });
  }

  for (const kind of ['submit', 'exit'] as const) {
    for (const locked of [undefined, 'mine/locked']) {
      it(`disables the native ${kind} button with its ${locked ? 'authored' : 'resting'} locked face`, () => {
        const Screen = (): JSX.Element => Form({ children: Panel({ children: [
          Form.Button({ type: kind, enabled: false, background: 'mine/rest', ...locked === undefined ? {} : { backgroundLocked: locked } }),
          ...kind === 'exit' ? [Form.Button({ type: 'submit' })] : [],
        ] }) });
        const result = compileFormScreen(Screen, { namespace: 'a', name: 'disabled_button' });
        const [button] = named(result.document, name => name.startsWith(kind === 'exit' ? 'dismiss_' : 'submit_'));

        expect(button).toMatchObject({ type: 'button', enabled: false, locked_control: 'locked' });
        const state = button.controls?.find(entry => Object.keys(entry)[0]?.startsWith('locked@'));
        const face = drawnFace(result.faces, Object.keys(state ?? {})[0]?.split('.').at(-1) ?? '');

        expect(JSON.stringify(face)).toContain(locked ?? 'mine/rest');
        expect(button.button_mappings?.[0]?.to_button_id).toBe(kind === 'exit' ? 'button.menu_exit' : 'button.submit_custom_form');
      });
    }
  }
});

describe('an inline select on a compiled modal', () => {
  const Picker = (): JSX.Element => Form({
    children: Panel({
      padding: 6,
      children: [
        jsx(Select, {
          name: 'view',
          defaultValue: 'third',
          bullet: 'mine/off',
          bulletSelected: 'mine/on',
          bulletWidth: 8,
          bulletHeight: 8,
          flexDirection: 'column',
          gap: 2,
          width: 120,
          children: [
            Option({ value: 'first', label: 'First person', width: '100%', height: 17 }),
            Option({ value: 'third', label: 'Third person', width: '100%', height: 17 }),
          ],
        }),
        Form.Button({ type: 'submit', label: 'Save' }),
      ],
    }),
  });

  const compiled = compileFormScreen(Picker, { namespace: 'a', name: 'picker' });

  const named = (document: Record<string, unknown>, wanted: (name: string) => boolean): [string, Control][] => {
    const found: [string, Control][] = [];

    eachControl(document as Parameters<typeof eachControl>[0], (name, control) => {
      if (wanted(name)) {
        found.push([name, control]);
      }
    });

    return found;
  };

  it('draws every option row in place, the default one selected', () => {
    const rows = named(compiled.face.document, name => name.startsWith('option_'));

    expect(rows.map(([name]) => name)).toEqual(['option_0', 'option_1']);
    expect(rows[0]?.[1].offset).toEqual([0, 0]);
    expect(rows[1]?.[1].offset).toEqual([0, 19]);
    expect(rows[0]?.[1].size).toEqual([120, 17]);

    const bullets = rows.map(([, row]) => row.controls?.find(entry => 'bullet' in entry)?.['bullet']?.texture);

    expect(bullets).toEqual(['mine/off', 'mine/on']);

    const labels = rows.map(([, row]) => row.controls?.find(entry => 'label' in entry)?.['label']);

    expect(labels[0]?.text).toBe('First person');
    // Past the bullet and its gap, vertically centred in the row.
    expect(labels[0]?.offset?.[0]).toBe(12);
  });

  it('stands the engine selection in: an in-place dropdown owning placed radio toggles', () => {
    const [stub] = named(compiled.document, name => name.startsWith('stub@'));
    const hosts = named(compiled.document, name => name.startsWith('option_'));
    const rows = named(compiled.document, name => name === 'row');
    const toggles = named(compiled.document, name => name.startsWith('toggle@'));

    expect(stub?.[1].type).toBe('dropdown');
    expect(stub?.[1].dropdown_name).toBe('custom_dropdown');
    expect(stub?.[1].dropdown_content_control).toBe('content_0');
    // An index is legal only on a direct child of the control declaring the
    // collection, and a toggle takes none: each option is a stack declaring
    // it, whose one child carries the index and holds the toggle.
    expect(hosts.map(([, host]) => host.collection_name)).toEqual(['custom_dropdown', 'custom_dropdown']);
    expect(hosts[1]?.[1].offset).toEqual([0, 19]);
    expect(rows.map(([, row]) => row.collection_index)).toEqual([0, 1]);
    expect(toggles.map(([name]) => name.split('@')[1])).toEqual([
      'core_ui_form_components.compiled_option_toggle',
      'core_ui_form_components.compiled_option_toggle',
    ]);
    // The engine's own name: the only one a press on an option reaches the form through.
    expect(toggles.map(([, toggle]) => toggle.toggle_name)).toEqual(['custom_dropdown_radio_toggle', 'custom_dropdown_radio_toggle']);
    expect(toggles[0]?.[1].controls?.map(entry => Object.keys(entry)[0])).toEqual([
      'unchecked', 'checked', 'unchecked_hover', 'checked_hover',
      'unchecked_locked', 'checked_locked', 'unchecked_locked_hover', 'checked_locked_hover',
    ]);
  });

  it('carries no variable into the mounted subtree', () => {
    const [field] = named(compiled.document, name => name === 'field');

    expect(JSON.stringify(field?.[1])).not.toContain('"$');
  });
});

describe('a multiple select on a compiled modal', () => {
  const OFF: readonly [number, number, number] = [0, 0, 0];
  const ON: readonly [number, number, number] = [1, 1, 1];

  const Picker = (): JSX.Element => Form({
    children: Panel({
      padding: 6,
      children: [
        jsx(Toggle, { name: 'sound' }),
        jsx(Select, {
          name: 'notices',
          multiple: true,
          defaultValue: ['join', 'buy'],
          optionBackground: 'mine/off',
          optionSelected: 'mine/on',
          optionAlign: 'center',
          optionColor: OFF,
          optionColorSelected: ON,
          optionDropSelected: 1,
          flexDirection: 'row',
          width: 150,
          children: [
            Option({ value: 'join', label: 'Join', flexGrow: 1, height: 20 }),
            Option({ value: 'leave', label: 'Leave', flexGrow: 1, height: 20 }),
            Option({ value: 'buy', label: 'Buy', flexGrow: 1, height: 20 }),
          ],
        }),
        jsx(Toggle, { name: 'music' }),
        Form.Button({ type: 'submit', label: 'Save' }),
      ],
    }),
  });

  const compiled = compileFormScreen(Picker, { namespace: 'a', name: 'notices' });

  const named = (document: Record<string, unknown>, wanted: (name: string) => boolean): [string, Control][] => {
    const found: [string, Control][] = [];

    eachControl(document as Parameters<typeof eachControl>[0], (name, control) => {
      if (wanted(name)) {
        found.push([name, control]);
      }
    });

    return found;
  };

  const labelOf = (look: Control | undefined): Control | undefined =>
    look?.controls?.find(entry => 'label' in entry)?.['label'];

  it('draws every default value selected, and the rest at rest', () => {
    const rows = named(compiled.face.document, name => name.startsWith('option_'));
    const surfaces = rows.map(([, row]) => JSON.stringify(row.controls));

    expect(rows).toHaveLength(3);
    expect(surfaces[0]).toContain('mine/on');
    expect(surfaces[1]).toContain('mine/off');
    expect(surfaces[2]).toContain('mine/on');
  });

  it('stands the engine toggle of each option in, in the rows after the field before it', () => {
    const hosts = named(compiled.document, name => /^option_\d$/.test(name));
    const toggles = named(compiled.document, name => name === 'toggle@core_ui_form_components.toggle');

    expect(hosts.map(([, host]) => host.collection_name)).toEqual(['custom_form', 'custom_form', 'custom_form']);
    // No dropdown: each option owns a row of its own and answers there.
    expect(named(compiled.document, name => name.startsWith('stub@'))).toHaveLength(0);
    expect(toggles.map(([, toggle]) => toggle.collection_index)).toEqual([1, 2, 3]);
    expect(toggles[0]?.[1].controls?.map(entry => Object.keys(entry)[0])).toEqual([
      'unchecked', 'checked', 'unchecked_hover', 'checked_hover',
      'unchecked_locked', 'checked_locked', 'unchecked_locked_hover', 'checked_locked_hover',
    ]);

    // The toggle after the select answers in the row after its last option.
    const fields = named(compiled.document, name => name === 'field@core_ui_form_components.toggle');

    expect(fields.map(([, field]) => field.collection_index)).toEqual([0, 4]);
  });

  it('colours and drops the label with the state it is drawn in', () => {
    const [[, toggle] = ['', {} as Control]] = named(compiled.document, name => name === 'toggle@core_ui_form_components.toggle');
    const looks = Object.fromEntries((toggle.controls ?? []).map(entry => Object.entries(entry)[0] ?? ['', {}]));
    const rest = labelOf(looks['unchecked']);
    const selected = labelOf(looks['checked']);

    expect(rest?.text).toBe('Join');
    expect(rest?.color).toEqual(OFF);
    expect(selected?.color).toEqual(ON);
    expect(selected?.offset?.[1]).toBe(Number(rest?.offset?.[1]) + 1);
    expect(selected?.offset?.[0]).toBe(rest?.offset?.[0]);
  });

  it('carries no variable into the mounted subtree', () => {
    // The select's own control: the one holding the option hosts.
    const [[, field] = ['', {} as Control]] = named(compiled.document, name => name.startsWith('field_'))
      .filter(([, control]) => control.controls?.some(entry => 'option_0' in entry) === true);

    expect(field.controls).toHaveLength(3);
    expect(JSON.stringify(field)).not.toContain('"$');
  });
});
