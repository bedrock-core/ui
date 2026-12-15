/** @jsxImportSource @bedrock-core/ui-runtime */
import { Button, Container, createContext, Panel, Screen, Text, useClientState, useContext, useState, type JSX } from '@bedrock-core/ui-runtime';
import { describe, expect, it, vi } from 'vitest';
import { transformClientState } from '../builder/transforms/client-state';
import { compileScreen } from '../compile';
import { compileFormScreen } from '../hosts/form/compile';

const spec = { namespace: 'test', name: 'press' };

function Trigger({ run }: { run: () => void }): JSX.Element {
  return <Button width={32} height={20} onPress={() => run()} />;
}

describe('client press effects', () => {
  it('resolves named writers, aliases and forwarding without allocating a script entry', () => {
    function Counter(): JSX.Element {
      const [count, write] = useClientState(0);
      const assign = write;
      const option = 2;
      const select = choose;
      const next = () => select();
      return <Panel><Trigger run={next} /><Text width={48}>{count}</Text></Panel>;

      function choose(): void {
        assign(option);
      }
    }

    const form = compileFormScreen(() => <Screen><Counter /></Screen>, spec);
    const container = compileScreen(() => <Container virtual><Counter /></Container>, spec);

    expect(form.entries).toHaveLength(0);
    expect(container.allocation.channels).toBe(0);
    for (const document of [form.document, container.document]) {
      expect(JSON.stringify(document)).toContain('#id');
      expect(JSON.stringify(document)).toContain('§r2');
    }
  });

  it('initializes chained named presses after their captured state is available', () => {
    function Page(): JSX.Element {
      function reset(): void { set(0); }
      const [count, set] = useClientState(1);
      const forward = () => next();
      const next = () => choose();
      return <Screen><Panel>
        <Trigger run={forward} /><Trigger run={reset} /><Text>{count}</Text>
      </Panel></Screen>;

      function choose(): void { selectThree(); }
      function selectThree(): void { set(3); }
    }

    const form = compileFormScreen(Page, spec);

    expect(form.entries).toHaveLength(0);
    expect(JSON.stringify(form.document)).toContain('§r3');
  });

  it('uses the supplied effect per instance even when the value in the same row comes from the BP', () => {
    const save = vi.fn();
    const Context = createContext<() => void>(() => {});
    function ContextButton(): JSX.Element {
      const toggle = useContext(Context);
      return <Button onPress={() => toggle()} />;
    }

    function Page(): JSX.Element {
      const [label] = useState('value');
      const [active, setActive] = useClientState(false);
      const toggle = () => setActive(!active);
      return <Screen><Panel>
        <Text width={80}>{label}</Text>
        <Context value={toggle}><ContextButton /></Context>
        <Trigger run={save} />
      </Panel></Screen>;
    }

    const form = compileFormScreen(Page, spec);
    const buttons = form.entries.filter(entry => entry.element.type === 'button');

    save.mockClear();
    expect(buttons).toHaveLength(1);
    expect(form.entries.some(entry => entry.carrier === 'text')).toBe(true);
    Reflect.apply(buttons[0].element.props.onPress as () => void, undefined, [{}]);
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]).toHaveLength(0);
  });

  it('rejects mixed effects only when a forwarded callback is native', () => {
    const save = vi.fn();
    function Row({ run }: { run: () => void }): JSX.Element {
      return <Button onPress={() => { run(); save(); }} />;
    }
    function Page(): JSX.Element {
      const [, set] = useClientState(0);
      return <Screen><Row run={() => set(1)} /></Screen>;
    }
    expect(() => compileFormScreen(Page, spec)).toThrow(/cannot also run script effects/);
    expect(compileFormScreen(() => <Screen><Panel><Row run={save} /></Panel></Screen>, spec).entries).toHaveLength(1);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('detects an observed change of native assignment through an indirect selection', () => {
    function Page(): JSX.Element {
      const [active] = useState(false);
      const [count, set] = useClientState(0);
      const choices = [() => set(1), () => set(2)];
      return <Screen><Panel><Button onPress={choices[Number(active)]} /><Text>{count}</Text></Panel></Screen>;
    }
    expect(() => compileFormScreen(Page, spec)).toThrow(/changes its client press action/);
  });

  it.each([
    ['const reset = () => set(0); return <Button onPress={value === 9991 ? reset : () => set(1)} />;', 'build-time'],
    ['return <Button onPress={value === 9991 ? () => set(2) : save} />;', 'build-time'],
    ['const next = () => set(1); return <Button onPress={() => { next(); save(); }} />;', 'single-write'],
    ['return <Button onPress={() => set(value)} />;', 'build-time'],
    ['const copy = value; return <Button onPress={() => set(n => n + copy)} />;', 'build-time'],
    ['return <Button onPress={event => set(event)} />;', 'build-time'],
    ['return <Button onPress={() => set(n => { n + 1; })} />;', 'return one expression'],
    ['return <Button onPress={async () => set(1)} />;', 'synchronous'],
    ['return <Button onPress={(event = sideEffect()) => set(1)} />;', 'plain parameters'],
  ])('does not silently bake or delegate %s', (body, reason) => {
    const code = `import { useState, useClientState } from '@bedrock-core/ui';
      function Page() {const [,set] = useClientState(0); const [value] = useState(0); ${body} }`;

    expect(() => transformClientState(code, 'Page.tsx')).toThrow(reason);
  });
});
