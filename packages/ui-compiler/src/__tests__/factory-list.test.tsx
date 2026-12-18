/** @jsxImportSource @bedrock-core/ui-runtime */
import type { Player } from '@minecraft/server';
import { createStackNavigator, createStaticNavigation, Link } from '@bedrock-core/navigation';
import { Button, Image, List, Panel, Screen, Scroll, Swap, Text, compiledValuesOf, endRender, useClientState, type JSX } from '@bedrock-core/ui-runtime';
import { buildScreenOnce } from '@bedrock-core/ui-runtime/compile';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playerOwner } from '../../../ui-runtime/src/core/fabric';
import { presentCompiledForm } from '../../../ui-runtime/src/hosts/form/runtime';
import { __lastActionForm, __resetFormMocks, __resolveShow, __setDeferredShows } from '../../../ui-runtime/src/__mocks__/@minecraft/server-ui';
import { transformUi } from '../builder/transforms';
import { compileFormScreen } from '../hosts/form/compile';
import { formRouter } from '../hosts/form/router';
import { eachControl } from '../__fixtures__/helpers';
import type { Control } from '../jsonui';

const player = { id: 'list-test' } as Player;
const spec = { namespace: 'test', name: 'lists' };

afterEach(() => {
  endRender(player);
  __resetFormMocks();
});

function fixture(a: number, b: number, select = vi.fn()) {
  return function Lists(): JSX.Element {
    const [hidden, setHidden] = useClientState(false);
    const column = (group: string, count: number): JSX.Element => (
      <Scroll width={135} height={95}>
        <List
          items={Array.from({ length: count }, (_, i) => ({ id: group + String(i), icon: 'icon' + String(i) }))}
          width="100%" gap={3}
          row={item => (
            <Panel height={18} width="100%" flexDirection="row">
              <Button height={18} width={80} flexDirection="row" onPress={() => select(item.id)}>
                <Image width={12} height={12} texture={item.icon} />
                <Text width={55} height={10} visible={!hidden}>{item.id}</Text>
              </Button>
              <Swap width={35} height={18}>
                <Swap.Look state="off"><Text>Pin</Text></Swap.Look>
                <Swap.Look state="on"><Text>Unpin</Text></Swap.Look>
              </Swap>
            </Panel>
          )}
        />
      </Scroll>
    );

    return (
      <Screen>
        <Panel width={280} height={160}>
          <Button width={60} height={20} onPress={() => setHidden(!hidden)}><Text>Toggle</Text></Button>
          <Panel flexDirection="row">{column('A', a)}{column('B', b)}</Panel>
          <Button width={60} height={20} onPress={() => select('next')}><Text>Next</Text></Button>
        </Panel>
      </Screen>
    );
  };
}

describe('action form lists', () => {
  it('compiles one row per runtime list under the regular title router, even when initially empty', () => {
    const compiled = compileFormScreen(fixture(0, 0), spec);
    const controls: Control[] = [];

    eachControl(compiled.document, (_, control) => controls.push(control));
    expect(compiled.table).toBeUndefined();
    expect(compiled.entries).toHaveLength(1);
    expect(compiled.snapshot.lists).toHaveLength(2);
    expect(JSON.stringify(formRouter([compiled], spec.namespace).router)).toContain(compiled.namespace);
    expect(controls.filter(item => item.factory?.name === 'buttons')).toHaveLength(2);
    expect(controls.filter(item => item.bindings?.some(binding => binding.binding_name === '#form_button_contents'
      && binding.binding_condition === 'always_when_visible'))).toHaveLength(2);
    const labels = controls.filter(item => item.bindings?.some(binding => binding.binding_name === '#form_button_text'
      && binding.binding_condition === 'always'));

    expect(labels).toHaveLength(2);
    expect(labels.every(label => label.bindings?.some(binding => binding.target_property_name === '#visible'))).toBe(true);
    expect(controls.filter(item => item.bindings?.some(binding => binding.binding_name === '#form_button_texture'))).toHaveLength(2);
    expect(controls.filter(item => item.type === 'button' && item.bindings?.some(binding => binding.binding_type === 'collection_details')
      && item.collection_index === undefined).length).toBeGreaterThanOrEqual(2);
  });

  it('passes page-local state to a scrolling factory when only its row reads the route', () => {
    const Navigation = createStaticNavigation(createStackNavigator({
      screens: { Home: () => <Link route="Index" />, Index: () => <Link route="Leaf" />, Leaf: () => <Text>Leaf body</Text> },
      screenOptions: { headerShown: false },
    }), { clientNavigation: { lazyPages: true, history: 'recent' } });
    function App(): JSX.Element {
      const [expanded, setExpanded] = useClientState(true);

      return (
        <Screen>
          <Panel>
            <Navigation onRouteChange={route => setExpanded(route === 'Home')} />
            <Scroll width={90} height={100} position="absolute">
              <List items={Array.of('First')} row={item => <Panel height={20}><Text visible={expanded}>{item}</Text></Panel>} />
            </Scroll>
          </Panel>
        </Screen>
      );
    }
    const { document } = compileFormScreen(App, spec);
    const stacks: Control[] = [];

    eachControl(document, (_, control) => {
      if (control.factory?.name === 'buttons') { stacks.push(control); }
    });
    expect(stacks).toMatchObject([{ factory: { factory_variables: ['$reading_0_value'] } }]);
    expect(JSON.stringify(document.reading_0_overlay)).toContain('$scrolling_content');
    expect(JSON.stringify(document.screen)).not.toContain('$scrolling_content');
    for (const index of [0, 1, 2]) {
      const page = document['reading_0_page_' + index] as Control;
      const children = page.controls![0].reading.controls!;
      const front = children.find(entry => entry.front)!.front;

      expect(front.controls).toContainEqual({ ['overlay@' + document.namespace + '.reading_0_overlay']: {} });
      expect(children.some(entry => entry.overlay)).toBe(false);
    }
  });

  it('keeps fixed entries before list data and sends the original row callback and texture', async () => {
    const compiled = compileFormScreen(fixture(3, 2), spec);
    const select = vi.fn();
    const owner = playerOwner(player);
    const empty = buildScreenOnce(fixture(0, 0, select), owner);

    expect(compiledValuesOf(empty, compiled.snapshot).values).toEqual(['t']);
    const large = buildScreenOnce(fixture(16, 3, select), owner);

    __setDeferredShows(true);
    const pending = presentCompiledForm(player, large, compiled.title, compiled.snapshot);
    const form = __lastActionForm();

    expect(form?.buttons).toHaveLength(20);
    expect(form?.buttons[1]).toBe('§0§rA0');
    expect(form?.buttons[18]).toBe('§1§rB1');
    expect(form?.icons[18]).toBe('icon1');
    __resolveShow({ canceled: false, selection: 18 });
    await pending;
    expect(select).toHaveBeenCalledWith('B1');
  });

  it('only bakes proven literal arrays, in both source passes', () => {
    const code = "import { List as Rows, Text } from '@bedrock-core/ui'; const fixed = [{id:'A'}, {id:'B'}] as const; const page = (data) => <><Rows items={fixed} row={item => <Text>{item.id}</Text>}/><Rows items={data} row={item => <Text>{item.id}</Text>}/></>";

    for (const analyze of [true, false]) {
      const result = transformUi(code, 'test.screen.tsx', '.', undefined, analyze);

      expect(result.match(/__fixedItems/g)).toHaveLength(1);
      expect(result.match(/__textDynamic/g)).toHaveLength(1);
    }
  });

  it('rejects rows with more fields than a native entry can carry', () => {
    const invalid = () => <Screen><Panel><List items={['a']} row={name => <Panel><Text>{name}</Text><Text>{name}</Text></Panel>} /></Panel></Screen>;

    expect(() => compileFormScreen(invalid, spec)).toThrow('one text field');
  });

  it('rejects a second visibility flag or a live container in a factory row', () => {
    const invalid = (nested: boolean) => () => (
      <Screen>
        <Panel><List items={['a']} row={name => (
          <Panel height={20}>
            <Panel background="active" liveVisible visible={true}>{nested ? <Text>{name}</Text> : undefined}</Panel>
            {nested ? undefined : <Panel background="other" liveVisible visible={false} />}
          </Panel>
        )} /></Panel>
      </Screen>
    );

    for (const nested of [true, false]) {
      expect(() => compileFormScreen(invalid(nested), spec)).toThrow('one liveVisible background Panel without children');
    }
  });

  it('keeps fixed client rows free of factory entries and BP callbacks', () => {
    // The JSX transform has already proved both items constant.
    const data = { __fixedItems: true, items: ['One', 'Two'] };
    const Fixed = () => (
      <Screen>
        <Panel>
          <List {...data} row={name => (
            <Swap width={50} height={16}>
              <Swap.Look state="off"><Text>{name}</Text></Swap.Look>
              <Swap.Look state="on"><Text>Selected</Text></Swap.Look>
            </Swap>
          )} />
        </Panel>
      </Screen>
    );
    const compiled = compileFormScreen(Fixed, spec);
    const document = JSON.stringify(compiled.document);

    expect(compiled.entries).toHaveLength(0);
    expect(compiled.snapshot.lists).toBeUndefined();
    expect(document).not.toContain('#form_button_contents');
    expect(document).toContain('One');
    expect(document).toContain('Two');
  });

  it('rejects a row whose controls change after the form was compiled', () => {
    const compiled = compileFormScreen(fixture(0, 0), spec);
    const changed = () => (
      <Screen>
        <Panel>
          <List items={['a']} row={name => <Text>{name}</Text>} />
          <List items={['b']} row={name => <Text>{name}</Text>} />
        </Panel>
      </Screen>
    );
    const tree = buildScreenOnce(changed, playerOwner(player));

    expect(() => compiledValuesOf(tree, compiled.snapshot)).toThrow('differs from its compiled template');
  });

  it('does not reserve a fake row in an empty second list or cap a large first list', () => {
    const { snapshot } = compileFormScreen(fixture(1, 1), spec);
    const tree = buildScreenOnce(fixture(32, 0), playerOwner(player));
    const { values } = compiledValuesOf(tree, snapshot);

    expect(values).toHaveLength(33);
    expect(values.at(-1)).toBe('§0§rA31');
  });
});
