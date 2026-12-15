/** @jsxImportSource @bedrock-core/ui-runtime */
import type { Player } from '@minecraft/server';
import { CommonActions, createStackNavigator, createStaticNavigation, Link } from '@bedrock-core/navigation';
import { Animation, Button, Container, Form, Image, List, Panel, Screen, Swap, Text, compiledValuesOf, endRender, useClientState } from '@bedrock-core/ui-runtime';
import { buildScreenOnce } from '@bedrock-core/ui-runtime/compile';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playerOwner } from '../../../ui-runtime/src/core/fabric';
import { presentCompiledForm } from '../../../ui-runtime/src/hosts/form/runtime';
import { __lastActionForm, __resetFormMocks, __resolveShow, __setDeferredShows } from '../../../ui-runtime/src/__mocks__/@minecraft/server-ui';
import { eachControl } from '../__fixtures__/helpers';
import { compileScreen } from '../compile';
import { compileFormScreen } from '../hosts/form/compile';
import type { Control, Document } from '../jsonui';

const spec = { namespace: 'test', name: 'press' };
const player = { id: 'press-test' } as Player;
const event = (id: string) => 'button.test_press_animation_press_' + id;
const flash = (id: string, reset?: string) => Animation.clip({
  alpha: Animation.timing({ from: 0, to: 1, duration: 0.1 }),
}, { on: Animation.press(id), ...(reset && { resetOn: Animation.press(reset) }) });
const target = (id: string, reset?: string) =>
  <Image width={12} height={12} texture="textures/ui/target" alpha={flash(id, reset).alpha} />;

function controls(document: Document): Control[] {
  const found: Control[] = [];

  eachControl(document, (_, control) => found.push(control));
  return found;
}

function expectSubmission(button: Control, id: string): void {
  expect(button.bindings).toContainEqual({ binding_type: 'collection_details', binding_collection_name: 'form_buttons' });
  expect(button.button_mappings).toEqual([
    { from_button_id: 'button.menu_select', to_button_id: 'button.form_button_click', mapping_type: 'pressed' },
    { from_button_id: 'button.menu_ok', to_button_id: 'button.form_button_click', mapping_type: 'focused' },
  ]);
  expect(button.controls?.filter(entry => entry.press_observer)).toEqual([{
    press_observer: {
      type: 'button', size: ['100%', '100%'], layer: 4, focus_enabled: false, consume_event: false,
      button_mappings: [{ from_button_id: 'button.menu_select', to_button_id: event(id), mapping_type: 'pressed', consume_event: false }],
    },
  }]);
}

afterEach(() => {
  endRender(player);
  __resetFormMocks();
});

describe('shared animation presses', () => {
  it('isolates identical server buttons, shares one observer across clips and keeps the response index', async () => {
    const save = vi.fn();
    const other = vi.fn();
    const App = () => (
      <Screen>
        <Panel>
          <Button width={32} height={16} onPress={other} />
          <Button width={32} height={16} animationId="save" onPress={save} />
          <Button width={32} height={16} animationId="unused" onPress={other} />
          {target('save')}{target('save')}
        </Panel>
      </Screen>
    );
    const compiled = compileFormScreen(App, spec);
    const native = controls(compiled.document).filter(control => control.button_mappings?.[0]?.to_button_id === 'button.form_button_click');

    expect(compiled.entries).toHaveLength(3);
    expect(native).toHaveLength(2);
    expect(native[0].controls).toHaveLength(3);
    expectSubmission(native[1], 'save');
    expect(native[1].controls?.slice(0, 3)).toEqual(native[0].controls);
    expect(controls(compiled.document).filter(control => control.play_event === event('save'))).toHaveLength(2);
    // Compilation probes handlers for state changes. Count only the live form response.
    save.mockClear();
    other.mockClear();
    __setDeferredShows(true);
    const result = presentCompiledForm(player, buildScreenOnce(App, playerOwner(player)), compiled.title, compiled.snapshot);

    expect(__lastActionForm()?.buttons).toHaveLength(3);
    __resolveShow({ canceled: false, selection: 1 });
    await result;
    expect(save).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it('observes one factory template while dispatching the selected runtime row', async () => {
    const select = vi.fn();
    const app = (items: string[], pick = vi.fn()) => () => (
      <Screen>
        <Panel>
          <List items={items} row={item => (
            <Panel height={20} flexDirection="row">
              <Button animationId="pick" width={60} height={20} onPress={() => pick(item)}><Text>{item}</Text></Button>
              <Swap animationId="pin" width={24} height={20}>
                <Swap.Look state="on" /><Swap.Look state="off" />
              </Swap>
            </Panel>
          )} />
          {target('pick', 'pin')}
        </Panel>
      </Screen>
    );
    const compiled = compileFormScreen(app([]), spec);
    const native = controls(compiled.document).filter(control => control.button_mappings?.[0]?.to_button_id === 'button.form_button_click');

    expect(compiled.entries).toHaveLength(0);
    expect(native).toHaveLength(1);
    expectSubmission(native[0], 'pick');
    expect(native[0].collection_index).toBeUndefined();
    expect(controls(compiled.document).filter(control =>
      control.type === 'toggle' && control.button_mappings?.[0]?.to_button_id === event('pin'))).toHaveLength(1);
    __setDeferredShows(true);
    const tree = buildScreenOnce(app(['One', 'Two'], select), playerOwner(player));
    const result = presentCompiledForm(player, tree, compiled.title, compiled.snapshot);

    expect(__lastActionForm()?.buttons).toHaveLength(2);
    __resolveShow({ canceled: false, selection: 1 });
    await result;
    expect(select).toHaveBeenCalledExactlyOnceWith('Two');
  });

  it('rejects event identities that vary across repetitions of one template', () => {
    const App = () => (
      <Screen><Panel>
        <List items={['a', 'b']} row={id => <Button width={18} height={18} animationId={id} onPress={() => {}} />} />
        {target('a')}
      </Panel></Screen>
    );
    const { snapshot } = compileFormScreen(App, spec);
    const tree = buildScreenOnce(App, playerOwner(player));

    expect(() => compiledValuesOf(tree, snapshot)).toThrow('differs from its compiled template');
  });

  it('keeps Link destinations in the static table and supports a separate reset press', () => {
    const { document, table } = compileFormScreen(() => (
      <Screen static>
        <Panel>
          <Link to="other" animationId="go" width={42} height={20} />
          <Link back animationId="back" width={42} height={20} />
          {target('go', 'back')}
        </Panel>
      </Screen>
    ), spec);
    const native = controls(document).filter(control => control.button_mappings?.[0]?.to_button_id === 'button.form_button_click');

    expect(table?.actions).toEqual([{ to: 'test:other' }, { back: true }]);
    expectSubmission(native[0], 'go');
    expectSubmission(native[1], 'back');
    expect(controls(document).some(control => control.animation_reset_name === event('back'))).toBe(true);
  });

  it('preserves local state updates without a form entry', () => {
    function App() {
      const [active, setActive] = useClientState(false);

      return (
        <Screen>
          <Panel>
            <Button animationId="change" onPress={() => setActive(!active)} width={42} height={20} />
            <Text visible={active}>Active</Text>
            {target('change')}
          </Panel>
        </Screen>
      );
    }
    const { document, entries } = compileFormScreen(App, spec);
    const input = controls(document).find(control => control.button_mappings?.[0]?.to_button_id === event('change'));

    expect(entries).toHaveLength(0);
    expect(input?.type).toBe('toggle');
    expect(input?.button_mappings?.[0].consume_event).toBe(false);
    expect(input?.button_mappings?.some(mapping => mapping.to_button_id === 'button.menu_select')).toBe(true);
  });

  it.each([false, true])('keeps a local route and Back press on their native inputs (recent history %s)', (recent) => {
    const Navigation = createStaticNavigation(createStackNavigator({
      screens: {
        Home: () => <Link animationId="open" route="Article" width={70} height={20} />,
        Article: () => <Link animationId="back" action={CommonActions.goBack()} width={70} height={20} />,
      },
      screenOptions: { headerShown: false },
    }), { clientNavigation: recent ? { lazyPages: true, history: 'recent' } : { maxDepth: 2, maxStates: 8 } });
    const { document } = compileFormScreen(() => (
      <Screen><Panel>{target('open', 'back')}<Navigation /></Panel></Screen>
    ), spec);
    const native = controls(document);

    for (const id of ['open', 'back']) {
      const input = native.find(control => control.type === 'toggle' && control.button_mappings?.[0]?.to_button_id === event(id));

      expect(input?.button_mappings?.[0].consume_event).toBe(false);
      expect(input?.button_mappings?.some(mapping => mapping.to_button_id === 'button.menu_select')).toBe(true);
    }
    expect(native.filter(control => control.button_mappings?.[0]?.to_button_id === event('open')).every(control => control.type === 'toggle')).toBe(true);
  });

  it('preserves native modal submit and dismiss mappings', () => {
    const { document } = compileFormScreen(() => (
      <Form><Panel>
        <Form.Button animationId="apply" type="submit" />
        <Form.Button animationId="dismiss" type="exit" />
        {target('apply', 'dismiss')}
      </Panel></Form>
    ), spec);

    for (const [id, native] of [['apply', 'button.submit_custom_form'], ['dismiss', 'button.menu_exit']]) {
      const button = controls(document).find(control => control.button_mappings?.[0]?.to_button_id === native);

      expect(button?.controls?.at(-1)?.press_observer?.button_mappings?.[0].to_button_id).toBe(event(id));
    }
  });

  it('rejects a chest slot without a native form button', () => {
    expect(() => compileScreen(() => (
      <Container entity="test:box"><Panel>
        <Button animationId="slot" onPress={() => {}} width={24} height={18} />
        {target('slot')}
      </Panel></Container>
    ), spec)).toThrow('Animation.press requires');
  });
});
