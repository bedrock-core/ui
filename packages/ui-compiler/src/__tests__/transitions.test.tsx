/** @jsxImportSource @bedrock-core/ui-runtime */
import { CommonActions, createStackNavigator, createStaticNavigation, Link } from '@bedrock-core/navigation';
import {
  Button, Form, List, Panel, Screen, Text, Transition, compiledKeyOf, compiledTitleOf, compiledValuesOf,
  registerCompiledScreen, screenForKey, transitionScreen, useClientState, type ScreenTransitions,
} from '@bedrock-core/ui-runtime';
import { buildScreenOnce } from '@bedrock-core/ui-runtime/compile';
import type { Player } from '@minecraft/server';
import { playerOwner } from '../../../ui-runtime/src/core/fabric';
import type { Control } from '../jsonui';
import { describe, expect, it } from 'vitest';
import { compileFormScreen } from '../hosts/form/compile';
import { buildFormPack } from '../hosts/form/pack';
import { buildUiPack } from '../pack';

const spec = { namespace: 'travel', name: 'menu' };

function controlsIn(control: Control): Control[] {
  return [control, ...control.controls?.flatMap(entry => Object.values(entry).flatMap(controlsIn)) ?? []];
}

function expectLocalPress(screen: Control, action: string): void {
  const play = 'button.travel_local_' + action;
  const reset = 'button.travel_reset_local_' + action;
  const inputs = controlsIn(screen).filter(control => control.button_mappings?.some(mapping =>
    mapping.from_button_id === 'button.menu_ok' && mapping.to_button_id === play));

  expect(inputs).toHaveLength(1);
  const [owner] = inputs;
  const gate = owner.controls!.find(entry => entry.transition_input)!.transition_input;

  expect(owner.button_mappings).toEqual([
    { from_button_id: 'button.menu_ok', to_button_id: play, mapping_type: 'focused', consume_event: false },
    { from_button_id: 'button.menu_select', to_button_id: 'button.menu_select', mapping_type: 'pressed' },
    { from_button_id: 'button.menu_ok', to_button_id: 'button.menu_ok', mapping_type: 'focused' },
  ]);
  expect(gate).toMatchObject({
    type: 'button', focus_enabled: false, consume_event: false, size: ['100%', '100%'],
    button_mappings: [{ from_button_id: 'button.menu_select', mapping_type: 'pressed', consume_event: false }],
  });
  const held = gate.controls!.find(entry => entry[gate.pressed_control!])![gate.pressed_control!];
  const listener = held.controls![0].play;
  const rearm = listener.controls![0].reset;

  for (const [input, event] of [[listener, play], [rearm, reset]] as const) {
    expect(input).toMatchObject({ type: 'button', focus_enabled: false, consume_event: false });
    expect(input.button_mappings).toEqual([
      { from_button_id: 'button.menu_select', to_button_id: event, mapping_type: 'global', consume_event: false },
    ]);

    const sources = controlsIn(screen).filter(c => c.button_mappings?.some(m =>
      m.from_button_id === 'button.menu_select' && m.to_button_id === event));

    expect(sources).toEqual([input]);
  }
}

const transitions: ScreenTransitions = {
  sizes: { full: ['100%', '100%'], small: [320, 210] },
  enter: Transition.slide('left'), exit: Transition.slide('right'),
  actions: { resize: Transition.resize('full', 'small'), next: Transition.slide('up'), home: Transition.fade() },
  arrivals: ['resize', 'next'],
};

describe('screen transitions', () => {
  it('mounts each size and arrival on one shared layout and leaves ordinary screens on the vanilla mount', () => {
    const App = () => (
      <Screen transitions={transitions}>
        <Panel>
          <Button width={40} height={20} transition="resize" onPress={() => {}} />
          <Button width={40} height={20} transition="next" onPress={() => {}} />
          <Button width={40} height={20} transition="next" onPress={() => {}} />
        </Panel>
      </Screen>
    );
    const menu = compileFormScreen(App, spec);
    const plain = compileFormScreen(() => <Screen><Text>Other</Text></Screen>, { ...spec, name: 'plain' });
    const { hook, router, transitionHook } = buildFormPack([menu, plain], spec.namespace);
    const routes = (router.transition_selector as Control).property_bag!;

    expect(hook.document.third_party_server_screen).toEqual({ gamepad_cursor: true });
    expect(JSON.stringify(hook.document.main_screen_content)).toContain('travel_compiled_form_bridge');
    expect(transitionHook).toMatchObject({
      file: 'ui/ui_common.json',
      document: {
        namespace: 'common',
        base_screen: { modifications: [{
          array_name: 'controls', operation: 'insert_back',
          value: [{ travel_transition_bridge: {
            ignored: "(not ($screen_content = 'server_form.main_screen_content'))",
            factory: { name: 'server_form_factory', control_ids: { long_form: '@travel__forms.transition_selector' } },
          } }],
        }] },
      },
    });
    expect(buildUiPack([menu, plain], spec.namespace).hooks).toEqual([hook, transitionHook]);
    expect(buildUiPack([plain], spec.namespace).hooks).toEqual([hook]);
    expect(JSON.stringify(router.travel_title_selector)).toContain(plain.title);
    expect(JSON.stringify(router.travel_title_selector)).not.toContain(menu.title);
    expect(Object.keys(routes)).toHaveLength(7);
    expect(routes['#route_' + menu.title + '__window_resize_small']).toBeDefined();
    expect(routes['#route_' + menu.title + '__window_home_full']).toBeUndefined();
    expect(router.transition_0_exit).toMatchObject({ play_event: 'screen.exit_pop', end_event: 'screen.exit_end' });
    expect(router.transition_0_close).toMatchObject({ play_event: 'screen.exit_pop', to: ['25%', 0] });
    expect(router.transition_0_entrance).toMatchObject({ from: ['25%', 0], to: [0, 0] });
    // A press arms its way out; the pop plays it, less the exit slide every pop already makes.
    expect(router.transition_0_leave_next).toMatchObject({ play_event: 'button.travel_exit_next', from: [0, 0], to: [0, 0] });
    expect(router.transition_0_leave_next_go).toMatchObject({ play_event: 'screen.exit_pop', to: ['-25%', '-25%'] });
    expect(router.transition_0_leave_resize_go).toMatchObject({ play_event: 'screen.exit_pop', to: ['-25%', 0] });
    expect(router.transition_0_arrive_next).toMatchObject({ from: [0, '25%'], to: [0, 0] });
    expect(router.transition_0_resize_full).toMatchObject({ from: ['100%', '100%'], to: ['50% + 160px', '50% + 105px'] });
    expect(router.transition_0_arrive_resize_small).toMatchObject({ from: (router.transition_0_resize_full as Control).to, to: [320, 210] });
    expect(menu.transitions?.exits).toEqual(['resize', 'next']);
    expect(menu.entries).toHaveLength(3);
    expect(JSON.stringify(menu.document)).toContain('button.travel_exit_resize');
    const key = 'travel:menu';

    registerCompiledScreen(App, { key, title: menu.title, snapshot: menu.snapshot });
    const small = transitionScreen(App, { enter: 'resize', size: 'small' });

    expect(compiledTitleOf(small)).toBe(menu.title + '__window_resize_small');
    expect(compiledKeyOf(small)).toBe(key);
    expect(screenForKey(key)).toBe(App);
    expect(() => transitionScreen(App, { size: 'medium' })).toThrow('Unknown');
    expect(() => transitionScreen(App, { enter: 'home' })).toThrow('Unknown');
  });

  it('chains local press motion without submitting the form or claiming a native exit', () => {
    function App() {
      const [active, setActive] = useClientState(false);

      return (
        <Screen transitions={{ ...transitions, duration: 0.25 }}>
          <Panel>
            <Button width={44} height={20} transition="next" onPress={() => setActive(!active)} />
            <Text visible={active}>Local</Text>
          </Panel>
        </Screen>
      );
    }
    const menu = compileFormScreen(App, spec);
    const { router } = buildFormPack([menu], spec.namespace);

    expect(menu.transitions?.local).toEqual(['next']);
    expect(menu.transitions?.exits).toEqual([]);
    expect(JSON.stringify(menu.document)).toContain('button.travel_local_next');
    expect(router.transition_0_local_next_out).toMatchObject({
      duration: 0.25, play_event: 'button.travel_local_next', next: '@travel__forms.transition_0_local_next_in',
    });
    expect(router.transition_0_local_next_start).toMatchObject({ to: [0, '-25%'], next: '@travel__forms.transition_0_local_next_end' });
    expect(router.transition_0_local_next_end).toMatchObject({ from: [0, '25%'], to: [0, 0] });
    expect(router.transition_0_local_next_out).not.toHaveProperty('end_event');
  });

  it('scopes slide and fade pointer playback to release while preserving native selection', () => {
    function App() {
      const [active, setActive] = useClientState(false);

      return (
        <Screen transitions={transitions}>
          <Panel>
            <Button width={44} height={20} transition="next" onPress={() => setActive(!active)} />
            <Button width={44} height={20} transition="home" onPress={() => setActive(!active)} />
            <Button width={44} height={20} transition="next" onPress={() => {}} />
          </Panel>
        </Screen>
      );
    }

    const menu = compileFormScreen(App, spec);
    const { router } = buildFormPack([menu], spec.namespace);

    for (const action of ['next', 'home']) {
      const key = 'transition_0_local_' + action;
      const reset = 'button.travel_reset_local_' + action;

      expectLocalPress(menu.document.screen as Control, action);

      for (const [first, second] of action === 'next' ? [['out', 'in'], ['start', 'end']] : [['out', 'in']]) {
        expect(router[key + '_' + first]).toMatchObject({
          play_event: 'button.travel_local_' + action, reset_event: reset, resettable: true, next: '@travel__forms.' + key + '_' + second,
        });
        const back = router[key + '_' + second] as Control;

        expect(back).toMatchObject({ reset_event: reset, resettable: true, to: first === 'out' ? 1 : [0, 0] });
        expect(back.next).toBeUndefined();
        expect(back.play_event).toBeUndefined();
        expect(back.end_event).toBeUndefined();
      }
    }

    expect(router.transition_0_leave_next).toMatchObject({ play_event: 'button.travel_exit_next', reset_event: 'button.travel_exit_clear' });
    expect(router.transition_0_exit).toMatchObject({ end_event: 'screen.exit_end' });
  });

  it.each([false, true])('resizes on playback without fading from either size (server resize also present %s)', server => {
    function App() {
      const [small, setSmall] = useClientState(false);

      return (
        <Screen transitions={transitions}>
          <Panel>
            <Button width={44} height={20} transition="resize" onPress={() => setSmall(!small)} />
            {server ? <Button width={44} height={20} transition="resize" onPress={() => {}} /> : null}
          </Panel>
        </Screen>
      );
    }

    const menu = compileFormScreen(App, spec);
    const { router } = buildFormPack([menu], spec.namespace);
    const base = 'transition_0_local_resize_resize_';

    expect(menu.transitions?.local).toEqual(['resize']);
    expect(menu.transitions?.exits).toEqual(server ? ['resize'] : []);
    expect(menu.entries).toHaveLength(server ? 1 : 0);
    expectLocalPress(menu.document.screen as Control, 'resize');
    const play = 'button.travel_local_resize';
    const tracks = Object.values(router).filter(track => typeof track === 'object' && 'play_event' in track && track.play_event === play);
    const pages = Object.entries(router).filter(([name]) => name.startsWith('page_window_'));

    expect(tracks).toHaveLength(4);
    for (const track of tracks) {
      expect(track).toMatchObject({ anim_type: 'size', resettable: true, reset_event: 'button.travel_reset_local_resize' });
      expect(track).not.toHaveProperty('next');
    }
    expect(pages.length).toBeGreaterThan(0);

    for (const [, page] of pages) {
      const controls = controlsIn(page as Control);
      const owners = controls.filter(c => c.type === 'toggle');
      const sides = controls.filter(c => c.bindings?.some(b => b.source_control_name === owners[0].toggle_name));
      const stacks = controls.filter(c => c.type === 'stack_panel');

      expect(owners).toHaveLength(1);
      expect(owners[0]).toMatchObject({
        toggle_default_state: false, focus_enabled: false, sound_volume: 0,
        button_mappings: [{ from_button_id: play, to_button_id: 'button.menu_select', mapping_type: 'global', consume_event: false }],
      });
      expect(stacks).toHaveLength(2);
      for (const stack of stacks) {
        expect(stack.propagate_alpha).toBe(true);
        expect(stack).not.toHaveProperty('disable_anim_fast_forward');
      }
      expect(sides).toHaveLength(8);
      expect(sides.filter(c => c.visible)).toHaveLength(4);
      expect(sides.every(c => c.disable_anim_fast_forward && c.anims?.length)).toBe(true);
      expect(sides.every(c => c.animation_reset_name === 'button.travel_reset_local_resize')).toBe(true);
    }

    for (const [axis, gap, halfway] of [
      ['horizontal', ['50% - 160px', '100%'], ['25% - 80px', '100%']],
      ['vertical', ['100%', '50% - 105px'], ['100%', '25% - 52.5px']],
    ] as const) {
      const zero = axis === 'horizontal' ? ['0%', '100%'] : ['100%', '0%'];

      for (const size of ['full', 'small']) {
        const key = base + axis + '_' + size;
        const end = size === 'small' ? gap : zero;

        expect(router[key]).toMatchObject({ from: size === 'small' ? zero : gap, to: end, play_event: play });
        expect(router[key + '_arrive']).toMatchObject({ from: halfway, to: end });

        if (server) {
          expect(router[key + '_exit']).toMatchObject({ from: end, to: halfway, play_event: 'button.travel_exit_resize', resettable: true });
        } else {
          expect(router[key + '_exit']).toBeUndefined();
        }
      }
    }
  });

  it('shares one resize direction across separate client buttons', () => {
    function App() {
      const [a, setA] = useClientState(false);
      const [b, setB] = useClientState(false);

      return (
        <Screen transitions={transitions}>
          <Panel>
            <Button width={44} height={20} transition="resize" onPress={() => setA(!a)} />
            <Button width={44} height={20} transition="resize" onPress={() => setB(!b)} />
          </Panel>
        </Screen>
      );
    }

    const menu = compileFormScreen(App, spec);
    const { router } = buildFormPack([menu], spec.namespace);
    const pages = Object.entries(router).filter(([name]) => name.startsWith('page_window_'));

    expect(menu.entries).toHaveLength(0);
    expect(pages.length).toBeGreaterThan(0);

    for (const [, page] of pages) {
      const controls = controlsIn(page as Control);
      const owners = controls.filter(c => c.type === 'toggle');
      const wrapper = controls.find(c => c.controls?.some(entry => Object.values(entry).includes(owners[0])));

      expect(owners).toHaveLength(1);
      expect(wrapper).toMatchObject({ propagate_alpha: true });
      expect(wrapper).not.toHaveProperty('disable_anim_fast_forward');
      expect(owners[0].button_mappings).toEqual([{
        from_button_id: 'button.travel_local_resize', to_button_id: 'button.menu_select',
        mapping_type: 'global', consume_event: false,
      }]);
      expect(controls.filter(c => c.bindings?.some(b => b.source_control_name === owners[0].toggle_name))).toHaveLength(8);
    }
  });

  it.each([false, true])('keeps local route and Back transitions inside the form (recent history %s)', recent => {
    const Navigation = createStaticNavigation(createStackNavigator({
      screens: {
        Home: () => <Link transition="next" route="Article" width={70} height={20} />,
        Article: () => <Link transition="home" action={CommonActions.goBack()} width={70} height={20} />,
      },
      screenOptions: { headerShown: false },
    }), { clientNavigation: recent ? { lazyPages: true, history: 'recent' } : { maxDepth: 2, maxStates: 8 } });
    const menu = compileFormScreen(() => (
      <Screen transitions={transitions}><Panel><Navigation /></Panel></Screen>
    ), spec);
    const json = JSON.stringify(menu.document);

    expect(json).toContain('button.travel_local_next');
    expect(json).toContain('button.travel_local_home');
    expect(json).toContain('button.travel_reset_local_next');
    expect(json).toContain('button.travel_reset_local_home');
    expect(json).not.toContain('button.travel_exit_next');
    expect(menu.transitions?.local).toEqual(['next', 'home']);
  });

  it('preserves transition selections for static links and modal submission', () => {
    const link = compileFormScreen(() => (
      <Screen static transitions={transitions}><Panel><Link to="other" transition="next" width={52} height={20} /></Panel></Screen>
    ), spec);
    const modal = compileFormScreen(() => (
      <Form transitions={transitions} onSubmit={() => {}}>
        <Panel><Form.Button type="submit" transition="next" /></Panel>
      </Form>
    ), { ...spec, name: 'modal' });
    const { transitionHook, router } = buildFormPack([link, modal], spec.namespace);

    expect(link.table?.actions).toEqual([{ to: 'travel:other', transition: 'next' }]);
    expect(JSON.stringify(modal.document)).toContain('button.travel_exit_next');
    expect(JSON.stringify(transitionHook?.document)).toContain('"custom_form":"@travel__forms.transition_selector"');
    expect((router.transition_selector as Control).property_bag!['#route_' + modal.title]).toBeUndefined();
    // Vanilla's pop already carries screen content the whole exit distance.
    expect(Object.entries(router).find(([name]) => name.endsWith('_close_content'))?.[1]).toMatchObject({ to: [0, 0] });
    expect(JSON.stringify(router.travel_title_selector)).toContain('#route_' + modal.title);
  });

  it('binds per-row actions to the collection tag without parsing a label or icon', () => {
    const app = (items: string[]) => () => (
      <Screen transitions={transitions}>
        <Panel><List items={items} row={item => (
          <Button width={82} height={20} transition={item || 'home'} onPress={() => {}}><Text>{item}</Text></Button>
        )} /></Panel>
      </Screen>
    );
    const menu = compileFormScreen(app([]), spec);
    const owner = playerOwner({ id: 'travel' } as Player);
    const values = (items: string[]) => compiledValuesOf(buildScreenOnce(app(items), owner), menu.snapshot).values;

    expect(values(['next', 'home']).slice(-2)).toEqual(['§0§r§1§rnext', '§0§r§2§rhome']);
    expect(JSON.stringify(menu.document)).toContain("('%.12s' * #form_button_text) = '§0§r§1§r'");
    expect(() => values(['missing'])).toThrow('missing from the screen actions');
  });

  it('reads one row indicator without allocating a button or losing the row transition', () => {
    const app = (items: boolean[]) => () => (
      <Screen transitions={transitions}>
        <Panel><List items={items} row={selected => (
          <Panel width={82} height={20}>
            <Panel width={82} height={20} position="absolute" background="active" visible={selected} liveVisible />
            <Button width={82} height={20} transition="next" onPress={() => {}}><Text>Go</Text></Button>
          </Panel>
        )} /></Panel>
      </Screen>
    );
    const menu = compileFormScreen(app([]), spec);
    const owner = playerOwner({ id: 'travel' } as Player);
    const { values } = compiledValuesOf(buildScreenOnce(app([false, true]), owner), menu.snapshot);
    const row = Object.values(menu.document).find(control => typeof control === 'object' && '$tag' in control && control.$tag === '§0§r');
    const json = JSON.stringify(row);

    expect(values).toEqual(['§0§r§1§rGo', '§r§0§r§1§rGo']);
    expect(json).toContain("(('%.9s' * #form_button_text) = '§r§0§r')");
    expect(json).toContain("((('%.12s' * #form_button_text) = '§0§r§1§r') or (('%.15s' * #form_button_text) = '§r§0§r§1§r'))");
  });

  it('rejects invalid names, dimensions, and impossible button actions', () => {
    const compile = (config?: ScreenTransitions, action = 'next') => compileFormScreen(() => (
      <Screen transitions={config}><Panel><Button width={32} height={20} transition={action} onPress={() => {}} /></Panel></Screen>
    ), spec);

    expect(() => compile()).toThrow('needs a Screen');
    expect(() => compile(transitions, 'unknown')).toThrow('unknown action');
    expect(() => compile({ ...transitions, sizes: { full: [0, 210] } })).toThrow('positive');
    expect(() => compile({ ...transitions, actions: { 'bad key': Transition.fade() } })).toThrow('invalid action');
    expect(() => compile({ ...transitions, sizes: undefined })).toThrow('two declared sizes');
    expect(() => compile({ ...transitions, arrivals: ['missing'] })).toThrow('unknown arrival');
  });
});
