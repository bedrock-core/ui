import { describe, expect, it } from 'vitest';
import type { ValueObservation } from '@bedrock-core/ui-runtime/compile';
import { markValueSources } from '../builder/transforms/text';
import { transformUi } from '../builder/transforms';
import { compareValue } from '../builder/valueDependencies';
import { checkLiveness } from '../compile';

const origins = (source: string): string[][] => {
  const result = markValueSources(source, 'page.tsx', 'page.tsx');

  return [...result.matchAll(/"origins":(\[[^\]]+\])/g)].map(match => JSON.parse(match[1]));
};

describe('source dependencies', () => {
  it('resolves imported symbols, aliases and combinations before client lowering', () => {
    expect(origins(`
      import * as UI from '@bedrock-core/ui';
      import { Text as Label, useState as state } from '@bedrock-core/ui-runtime';
      const Icon = UI.Image;
      function Item({ title }) {
        const [count] = state(0);
        const [open] = UI.useClientState(false);
        const [selected] = UI.useReducer(reducer, 0);
        const alias = (count as number) + selected;
        return <>
          <Label>{2 + 3}</Label>
          <Icon texture={alias === 3 ? 'on' : 'off'} />
          <UI.Text>{open}</UI.Text>
          <Label>{open ? count : 0}</Label>
          <Label>{\`\${alias} \${externalValue}\`}</Label>
          <Label>{count.toFixed(2)}</Label>
        </>;
      }
    `)).toEqual([['build'], ['runtime'], ['client'], ['client', 'runtime'], ['runtime', 'unknown'], ['runtime', 'unknown']]);
  });

  it('tracks visibility separately from content and respects the last writer', () => {
    expect(origins(`
      import { Panel, Text, useState, useClientState } from '@bedrock-core/ui';
      import { jsx } from '@bedrock-core/ui/jsx-runtime';
      function Row() {
        const [count] = useState(0);
        const [selected] = useClientState(false);
        const visible = count === 9991;
        Panel({ visible });
        jsx(Panel, { visible: count > 0, ...other });
        return <><Panel visible={selected}/><Text visible={visible}>Title</Text></>;
      }
    `)).toEqual([['runtime'], ['unknown'], ['client'], ['runtime'], ['build']]);
  });

  it('keeps state dependencies of alternate returns with literal values', () => {
    expect(origins(`
      import { Image, Text, useState } from '@bedrock-core/ui';
      function Label() {
        const [count] = useState(0);
        if (count === 9991) return <Text>Rare</Text>;
        return <Text>Usual</Text>;
      }
      function Icon() {
        const [count] = useState(0);
        return count === 9991 ? <Image texture="a"/> : <Image texture="b"/>;
      }
    `)).toEqual(Array(4).fill(['runtime']));
  });

  it('preserves the origin of a value behind a type guard', () => {
    expect(origins(`
      import { Text } from '@bedrock-core/ui';
      const title = 'Title';
      const label = typeof title === 'string' ? <Text>{title}</Text> : null;
    `)).toEqual([['build']]);
  });

  it('leaves shadowed hooks, mutable aliases, cycles and unknown calls unresolved', () => {
    expect(origins(`
      import { Text, Image, useState } from '@bedrock-core/ui';
      function Body(useState) {
        const [flag] = useState(false);
        const a = b, b = a;
        let mutable = 'a';
        return <>
          <Text>{flag}</Text><Text>{a}</Text><Text>{mutable}</Text>
          <Text>{Date.now()}</Text><Image texture={getIcon()} />
        </>;
      }
      function Other(Text, Image) { return <><Text>Foreign</Text><Image /></>; }
    `)).toEqual(Array(5).fill(['unknown']));
  });

  it('accounts for spread order, ordinary calls, JSX factories and i18n', () => {
    expect(origins(`
      import { Text, Image } from '@bedrock-core/ui';
      import { jsx as h } from '@bedrock-core/ui/jsx-runtime';
      import { i18n } from '../texts';
      const x = <><Image texture="a" {...props}/><Image {...props} texture="b" />
        <Text {...props}>{i18n.raw($ => $.title)}</Text></>;
      Text({ children: 'hello', ...props });
      h(Image, { ...props, texture: 'icon' });
    `)).toEqual([['unknown'], ['build'], ['build'], ['unknown'], ['build']]);
  });

  it('leaves style-only Text elements in translations untouched', () => {
    const source = `import { Text, Trans } from '@bedrock-core/ui';
      const gold = <Text color={GOLD} />;
      const x = <Trans components={{ gold, muted: Text({ color: MUTED }) }} />;`;

    expect(markValueSources(source, 'page.tsx', 'page.tsx')).toBe(source);
  });

  it('preserves lexical scope and leaves ambiguous writes unresolved', () => {
    const source = `
      import { Text, useContext } from '@bedrock-core/ui';
      import { Topic } from './topic';
      export function Page(props) {
        const label = useContext(Topic);
        props.title = compute();
        return <><Text>{props.title}</Text>{items.map(Topic => <Text>{label}</Text>)}</>;
      }
    `;
    const output = transformUi(source, 'page.tsx', '.', undefined, true);

    expect(output).not.toContain('.context(Topic)');
    expect(output).not.toContain('.prop(Page');
    expect(output).toContain('"unknown"');
  });

  it('keeps JSX conditions intact when tracking callers in a file without any Text or Image imports', () => {
    const source = `
      import { Row } from './row';
      export const List = ({ show, label }) => <>{show && <Row title={label} />}</>;
    `;
    const output = transformUi(source, 'page.screen.tsx', '.', undefined, true);

    expect(output).toContain('.attach(<Row visible={show} liveVisible={true}');
    expect(output).toContain('.prop(List,"label")');
    expect(output).not.toContain(' __coreInputs={');
    expect(transformUi(source, 'page.screen.tsx', '.')).not.toContain('__valueInputs');
  });

  it('uses client visibility for both branches and keeps script visibility overrides once', () => {
    const source = `
      import { Panel, Text, useClientState } from '@bedrock-core/ui';
      export function Page({ show }) {
        const [open, setOpen] = useClientState(false);
        const expanded = open;
        return <Panel>
          {expanded && <Text>A</Text>}
          {open ? <Text>B</Text> : <Text>C</Text>}
          {show && <Text visible={true} liveVisible>D</Text>}
        </Panel>;
      }
    `;

    for (const analyze of [true, false]) {
      const output = transformUi(source, 'page.screen.tsx', '.', undefined, analyze);

      expect(output.match(/__clientSelect\(setOpen, true, false\)/g)).toHaveLength(2);
      expect(output).toContain('__clientSelect(setOpen, false, true)');
      expect(output).toContain('visible={(true) && (show)} liveVisible');
      expect(output.match(/liveVisible/g)).toHaveLength(1);
    }
  });

  it('keeps build instrumentation out of the ordinary source transform', () => {
    const source = `import { Image } from '@bedrock-core/ui'; const x = <Image texture="x" />;`;

    expect(transformUi(source, 'page.tsx', '.')).toBe(source);
    expect(transformUi(source, 'page.tsx', '.', undefined, true)).toContain('__valueSource');
  });
});

describe('source and render comparison', () => {
  const base: ValueObservation = {
    site: 'menu.tsx:2:5', property: 'texture', position: 0, current: 'baked', origins: ['build'], changed: false, sameSite: true,
  };

  it('identifies the exact source when a single value would freeze a script input in a client binding', () => {
    expect(() => checkLiveness({
      values: [{ ...base, origins: ['client', 'runtime'] }], texts: [], props: [], geometry: [], variants: [], liveVisibles: [],
    }, 'menu', { form: true })).toThrow(/mixes client and script state in texture at menu.tsx:2:5/);
  });

  it('adds evidence from a changed render without erasing client dependencies or unknowns', () => {
    expect(compareValue({ ...base, changed: true })).toMatchObject({ inferred: ['runtime'], comparison: 'different' });
    expect(compareValue({ ...base, origins: ['client'], changed: true })).toMatchObject({
      inferred: ['client', 'runtime'], comparison: 'unresolved',
    });
    expect(compareValue({ ...base, origins: ['unknown'] })).toMatchObject({ inferred: ['unknown'], comparison: 'unresolved' });
    expect(compareValue({ ...base, sameSite: false })).toMatchObject({ inferred: ['unknown'], comparison: 'unresolved' });
  });
});
