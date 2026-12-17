import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import type { compareValue } from '../src/builder/valueDependencies.ts';
import { run, setup } from './fixtures.ts';

type ValueReport = { values: ReturnType<typeof compareValue>[] };

function successful(result: ReturnType<typeof run>) {
  assert.equal(result.status, 0, result.stderr);

  return JSON.parse(result.stdout);
}

const asModule = (code: string) => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');

async function interact(output: string, linkedTitle?: string) {
  const bundle = await rolldown({ input: fileURLToPath(import.meta.resolve('@bedrock-core/ui-runtime/test/server')), platform: 'node' });
  const result = await bundle.generate({ format: 'esm' });

  await bundle.close();
  const serverUrl = asModule(result.output[0].code);
  const server = await import(serverUrl);
  const interaction = new server.MockSignal();

  server.world.afterEvents.playerInteractWithEntity = interaction;
  const uiUrl = asModule([
    'export const requests = [], responses = [], entries = [];',
    'export class ActionFormData {',
    '  title(value) { this.titleText = value; return this; }',
    '  button(value) { entries.push(value); return this; }',
    '  show(player) { requests.push({ player, title: this.titleText }); return Promise.resolve(responses.shift() ?? { canceled: true }); }',
    '}',
    'export class ModalFormData {}',
    'export const uiManager = { closeAllForms() {} };',
  ].join('\n')) + '#' + encodeURIComponent(output);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@minecraft/server') {
        return { url: serverUrl, shortCircuit: true };
      }

      if (specifier === '@minecraft/server-ui') {
        return { url: uiUrl, shortCircuit: true };
      }

      return next(specifier, context);
    },
  });

  try {
    const { requests, responses, entries } = await import(uiUrl);

    await import(pathToFileURL(output).href);
    assert.equal(interaction.__count, 1);
    const messages: string[] = [];
    const player = {
      id: 'fixture-player', isValid: true, name: 'Alex', clientSystemInfo: { locale: 'es_ES' },
      getDynamicProperty: () => undefined, sendMessage: (message: string) => messages.push(message),
    };

    interaction.__emit({ player, target: { hasTag: () => false } });
    assert.deepEqual(messages, []);
    assert.deepEqual(requests, []);
    const expected = [{ player, title: 'corev0009core1:basic_ui_menu' }];
    if (linkedTitle !== undefined) {
      responses.push({ canceled: false, selection: 0 });
      expected.push({ player, title: linkedTitle });
    }
    interaction.__emit({ player, target: { hasTag: (tag: string) => tag === 'ui_fixture_menu' } });

    for (let retries = 0; requests.length < expected.length && retries < 20; retries++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }

    assert.deepEqual(messages, ['Hola Alex']);
    assert.deepEqual(requests, expected);

    return entries;
  } finally {
    hooks.deregister();
  }
}

test('builds RP screens and translations with ordinary BP imports', async (t) => {
  const root = await setup(t, 'basic-ui');
  const prepared = successful(run(root, 'build', '--config', 'config.mts'));

  assert.deepEqual(prepared.packs, ['gameplay', 'resources']);
  assert.deepEqual(prepared.compilations.map(({ id }: { id: string }) => id).filter((id: string) => id.startsWith('template:resources:ui/')),
    ['template:resources:ui/info.screen.tsx']);

  const rp = join(root, 'dist/resources');
  const defs = JSON.parse(await readFile(join(rp, 'ui/_ui_defs.json'), 'utf8'));

  assert.ok(defs.ui_defs.includes('ui/shared.json'));
  assert.ok(defs.ui_defs.includes('ui/core-ui/screens/basic_ui/menu.json'));
  assert.ok(defs.ui_defs.includes('ui/core-ui/screens/basic_ui/info.json'));
  assert.match(await readFile(join(rp, 'ui/core-ui/screens/basic_ui/menu.json'), 'utf8'), /"text":"basic_ui\.menu\.title","localize":true/);
  assert.match(await readFile(join(rp, 'texts/en_US.lang'), 'utf8'), /fixture\.native=Preserved native text/);
  assert.match(await readFile(join(rp, 'texts/es_ES.lang'), 'utf8'), /basic_ui\.menu\.greeting=Hola %1\$s/);
  assert.deepEqual(JSON.parse(await readFile(join(rp, 'texts/languages.json'), 'utf8')), ['fr_FR', 'en_US', 'es_ES']);
  assert.match(await readFile(join(root, 'dist/gameplay/texts/es_ES.lang'), 'utf8'), /pack\.name=Prueba de interfaz/);
  assert.ok((await readdir(rp, { recursive: true })).every(path => !/\.(tsx?)$/.test(path)));
  const entry = join(root, 'dist/gameplay/scripts/main.js');
  const script = await readFile(entry, 'utf8');

  assert.match(script, /basic_ui_menu/);
  assert.ok(!/basic_ui_info|Second resource screen/.test(script));
  assert.ok(!/^import .*virtual:ui/m.test(script));
  await interact(entry);

  await writeFile(join(root, 'packs/resources/texts/es_ES.lang'), 'basic_ui.menu.greeting=Conflicting text\n');
  const conflict = run(root, 'build', '--config', 'config.mts');

  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /conflicts with generated translation/);
  assert.equal(await readFile(entry, 'utf8'), script);
  assert.match(await readFile(join(rp, 'texts/es_ES.lang'), 'utf8'), /Hola %1\$s/);
});

test('compares value sources against inferred channels without diagnostics changing either pack', async (t) => {
  const root = await setup(t, 'basic-ui');
  const before = process.env.BEDROCK_CORE_UI_ANALYZE;

  t.after(() => {
    if (before === undefined) { delete process.env.BEDROCK_CORE_UI_ANALYZE; }
    else { process.env.BEDROCK_CORE_UI_ANALYZE = before; }
  });
  await writeFile(join(root, 'packs/resources/ui/menu.screen.tsx'), [
    "import { Button, Panel, Screen, Text, Image, useState, useClientState } from '@bedrock-core/ui-runtime';",
    'export default function Menu() {',
    '  const [count] = useState(0);',
    '  const [open] = useClientState(false);',
    "  const label = () => count ? 'private label' : 'closed';",
    '  return <Screen><Panel>',
    '    <Text width={100}>{count}</Text>',
    '    <Text width={100}>{open ? "yes" : "no"}</Text>',
    '    <Image width={16} height={16} texture={count === 9991 ? "x" : "y"} />',
    '    <Image width={16} height={16} live texture={count ? "x" : "y"} />',
    '    <Text>{true ? "a" : "b"}</Text>',
    '    <Text width={100}>{label()}</Text>',
    '    <Panel visible={count === 9991}><Text live>Always carried</Text></Panel>',
    '    <Panel visible={open} />',
    '    <Panel visible={false} liveVisible />',
    '    <Image width={16} height={16} texture={open ? "textures/ui/start" : "textures/ui/end"} />',
    '    <Button width={80} height={20}><Text>Caption</Text></Button>',
    '  </Panel></Screen>;',
    '}',
  ].join('\n'));

  const uiRoot = join(root, 'packs/resources/ui');

  await writeFile(join(uiRoot, 'topic.ts'), [
    "import { createContext } from '@bedrock-core/ui-runtime';",
    "export const Topic = createContext({ label: 'default', icon: 'icon' });",
  ].join('\n'));
  await writeFile(join(uiRoot, 'label.tsx'), [
    "import { Text, Image, Panel, useContext as read } from '@bedrock-core/ui-runtime';",
    "import { Topic } from './topic';",
    'export function Label({ name: title }) { return <Text width={80}>{title}</Text>; }',
    'export function Forward(props) {',
    '  if (Reflect.ownKeys(props).length !== 1) throw Error("Analysis leaked into props");',
    '  return <Label name={props.title} />;',
    '}',
    'export const Spread = props => <Forward {...props} />;',
    'export function Mutated({ title }) { title = local(); return <Text>{title}</Text>; }',
    'function local() { return "other"; }',
    'export function Call({ name }) { return Label({ name: local() }); }',
    'export function Child({ children }) { return <Text width={80}>{children}</Text>; }',
    'export function Branch() {',
    '  const { label } = read(Topic);',
    '  return <Label name={label} />;',
    '}',
    'export function Value() {',
    '  const { label: name } = read(Topic);',
    '  const topic = read(Topic);',
    '  return <Panel><Forward title={name} /><Image width={12} height={12} texture={topic.icon} /></Panel>;',
    '}',
  ].join('\n'));
  await writeFile(join(uiRoot, 'info.screen.tsx'), [
    "import { Screen, Panel, useState, useClientState } from '@bedrock-core/ui-runtime';",
    "import { Topic } from './topic';",
    "import { Forward, Value, Spread, Mutated, Call, Child, Branch } from './label';",
    'export default function Info() {',
    '  const [count] = useState(0);',
    '  const [flag] = useClientState(false);',
    '  const label = count === 9991 ? "rare" : "same";',
    '  return <Screen><Panel>',
    '    <Forward title="same" /><Forward title={label} />',
    '    <Forward title={flag ? "yes" : "no"} />',
    '    <Topic value={{ label, icon: "x" }}>',
    '      <Value />',
    '      <Topic value={{ label: "same", icon: label }}><Value /></Topic>',
    '      <Value />',
    '    </Topic>',
    '    <Value />',
    '    <Spread title={label} />',
    '    <Mutated title="same" />',
    '    <Call name="same" />',
    '    <Child>{label}</Child>',
    '    <Topic value={{ label: "same", icon: "x" }}><Branch /></Topic>',
    '  </Panel></Screen>;',
    '}',
  ].join('\n'));

  const outputs = () => Promise.all(['resources/ui/core-ui/screens/basic_ui/menu.json',
    'resources/ui/core-ui/screens/basic_ui/info.json', 'gameplay/scripts/main.js']
    .map(path => readFile(join(root, 'dist', path), 'utf8')));

  process.env.BEDROCK_CORE_UI_ANALYZE = '0';
  const ordinary = run(root, 'build', '--config', 'config.mts');
  successful(ordinary);
  assert.doesNotMatch(ordinary.stderr, /\[ui:values\]/);
  const baseline = await outputs();
  for (const output of baseline) {
    assert.doesNotMatch(output, /__coreInputs|__valueInputs|(?:menu|label|info)(?:\.screen)?\.tsx:\d+:\d+/);
  }
  assert.equal((baseline[0].match(/\.live_image"/g) ?? []).length, 2);
  assert.deepEqual(await interact(join(root, 'dist/gameplay/scripts/main.js')), [
    't', '§r0', 'y', 'y', 'closed', 'f', 'Always carried', 'f',
  ]);

  process.env.BEDROCK_CORE_UI_ANALYZE = '1';
  const inspected = run(root, 'build', '--config', 'config.mts');
  successful(inspected);
  assert.deepEqual(await outputs(), baseline);
  const report = inspected.stderr.split(/\r?\n/).find(line => line.startsWith('[ui:values] {"screen":"menu"'));
  assert.ok(report);
  assert.doesNotMatch(report, /private label|closed|Caption/);
  const { values }: ValueReport = JSON.parse(report.slice('[ui:values] '.length));

  assert.equal(values[0].site, 'packs/resources/ui/menu.screen.tsx:7:5');
  assert.deepEqual(values.map(({ property, changed, current, inferred, comparison }) =>
    [property, changed, current, inferred, comparison]), [
    ['children', true, 'runtime', ['runtime'], 'match'],
    ['children', false, 'client', ['client'], 'match'],
    ['texture', false, 'runtime', ['runtime'], 'match'],
    ['texture', true, 'runtime', ['runtime'], 'match'],
    ['children', false, 'baked', ['build'], 'match'],
    ['children', true, 'runtime', ['runtime', 'unknown'], 'unresolved'],
    ['visible', false, 'runtime', ['runtime'], 'match'],
    ['children', false, 'runtime', ['build'], 'different'],
    ['visible', false, 'client', ['client'], 'match'],
    ['visible', false, 'runtime', ['build'], 'different'],
    ['texture', false, 'client', ['client'], 'match'],
  ]);

  const info = inspected.stderr.split(/\r?\n/).find(line => line.startsWith('[ui:values] {"screen":"info"'));
  assert.ok(info);
  const { values: forwarded }: ValueReport = JSON.parse(info.slice('[ui:values] '.length));

  assert.deepEqual(forwarded.map(value => value.origins), [
    ['build'], ['runtime'], ['client'],
    ['runtime'], ['build'],
    ['build'], ['runtime'],
    ['runtime'], ['build'],
    ['build'], ['build'],
    ['runtime'], ['unknown'], ['unknown'], ['runtime'], ['build'],
  ]);
  assert.equal(forwarded[0].site, forwarded[1].site);
  assert.equal(forwarded[1].changed, false);
  assert.equal(forwarded[2].current, 'client');
  assert.deepEqual(forwarded.map(value => value.current), [
    'baked', 'runtime', 'client',
    'runtime', 'baked',
    'baked', 'runtime',
    'runtime', 'baked',
    'baked', 'baked',
    'runtime', 'runtime', 'runtime', 'runtime', 'baked',
  ]);
});

test('links an imported live screen through a static menu reached from the behavior pack', async (t) => {
  const root = await setup(t, 'basic-ui');
  const ui = join(root, 'packs/resources/ui');
  await writeFile(join(ui, 'menu.screen.tsx'), [
    "import { Panel, Screen, Text } from '@bedrock-core/ui-runtime';",
    "import { Link } from '@bedrock-core/navigation';",
    "import Info from './info.screen.tsx';",
    'export default () => <Screen><Panel><Link width={80} height={20} to={Info}><Text>Info</Text></Link></Panel></Screen>;',
  ].join('\n'));
  await writeFile(join(ui, 'info.screen.tsx'), [
    "import { Button, Panel, Screen, Text, useState } from '@bedrock-core/ui-runtime';",
    'export default function Info() {',
    '  const [count, setCount] = useState(0);',
    '  return <Screen><Panel><Button width={80} height={20} onPress={() => setCount(count + 1)}><Text>{String(count)}</Text></Button></Panel></Screen>;',
    '}',
  ].join('\n'));
  const main = join(root, 'packs/gameplay/scripts/main.ts');
  await writeFile(main, (await readFile(main, 'utf8')) + [
    "import { screenForKey, staticScreen } from '@bedrock-core/ui-runtime';",
    "if (typeof screenForKey('basic_ui:info') !== 'function') throw Error('Missing live screen');",
    "if (JSON.stringify(staticScreen('basic_ui:menu')?.actions[0]) !== JSON.stringify({ to: 'basic_ui:info' })) throw Error('Missing menu destination');",
  ].join('\n'));
  successful(run(root, 'build', '--config', 'config.mts'));
  await interact(join(root, 'dist/gameplay/scripts/main.js'), 'corev0009core1:basic_ui_info');
});

test('preserves the client and script actions passed to the same imported button', async (t) => {
  const root = await setup(t, 'basic-ui');
  const ui = join(root, 'packs/resources/ui');

  await writeFile(join(ui, 'trigger.tsx'), [
    "import { Button } from '@bedrock-core/ui-runtime';",
    'export function Trigger({ run }) {',
    '  return <Button width={48} height={20} onPress={event => run(event)} />;',
    '}',
  ].join('\n'));
  await writeFile(join(ui, 'menu.screen.tsx'), [
    "import { Panel, Screen, Text, useClientState, useState } from '@bedrock-core/ui-runtime';",
    "import { Trigger } from './trigger';",
    'export default function Menu() {',
    '  const [count, write] = useClientState(0);',
    '  const [, save] = useState(false);',
    '  function selectTwo() { write(2); }',
    '  return <Screen><Panel>',
    '    <Trigger run={selectTwo} /><Trigger run={() => save(true)} />',
    '    <Text width={60}>{count}</Text>',
    '  </Panel></Screen>;',
    '}',
  ].join('\n'));

  successful(run(root, 'build', '--config', 'config.mts'));
  const document = await readFile(join(root, 'dist/resources/ui/core-ui/screens/basic_ui/menu.json'), 'utf8');

  assert.match(document, /§r2/);
  assert.doesNotMatch(document, /#bank_/);
  assert.equal((await interact(join(root, 'dist/gameplay/scripts/main.js'))).length, 1);
});

test('loads the UI plugin in a resource-only project', async (t) => {
  const root = await setup(t, 'basic-ui');
  const rp = join(root, 'packs/resources');
  const manifest = JSON.parse(await readFile(join(rp, 'manifest.json'), 'utf8'));

  await writeFile(join(rp, 'manifest.json'), JSON.stringify({ ...manifest, namespace: 'basic_ui' }));
  await rm(join(rp, 'ui/menu.screen.tsx'));
  await writeFile(join(root, 'ui.mts'), [
    'import { defineConfig } from "@bedrock-core/builder";',
    'import { i18n } from "@bedrock-core/i18n/builder";',
    'import { ui } from "@bedrock-core/ui-compiler";',
    'defineConfig({',
    '  profiles: { default: {',
    '    packs: { resources: { input: "packs/resources", output: "dist/resources", scripts: { tsconfig: "tsconfig.json" } } },',
    '    plugins: [i18n(), ui()],',
    '  } },',
    '});',
  ].join('\n'));
  const result = successful(run(root, 'build', '--config', 'ui.mts'));

  assert.deepEqual(result.packs, ['resources']);
  assert.match(await readFile(join(root, 'dist/resources/ui/core-ui/screens/basic_ui/info.json'), 'utf8'), /Second resource screen/);
  assert.ok(result.compilations.every(({ id }: { id: string }) => !id.startsWith('script:')));
});

test('loads i18n alone without compiling UI', async (t) => {
  const root = await setup(t, 'basic-ui');

  await writeFile(join(root, 'packs/gameplay/scripts/main.ts'), [
    'import { i18n } from \'../../resources/texts/index.ts\';',
    'export const label = i18n.raw($ => $.menu.title);',
    'export const message = i18n.forPlayer({ getDynamicProperty: () => undefined, clientSystemInfo: { locale: \'es_ES\' } }).t($ => $.menu.greeting, { name: \'Alex\' });',
  ].join('\n'));
  await writeFile(join(root, 'i18n.mts'), `
    import { defineConfig } from '@bedrock-core/builder';
    import { i18n } from '@bedrock-core/i18n/builder';

    defineConfig({
      profiles: {
        default: {
          packs: {
            gameplay: { input: 'packs/gameplay', output: 'dist/gameplay' },
            resources: { input: 'packs/resources', output: 'dist/resources' },
          },
          plugins: [i18n()],
        },
      },
    });
  `);
  const result = successful(run(root, 'build', '--config', 'i18n.mts'));

  assert.ok(result.compilations.every(({ id }: { id: string }) => !id.includes(':ui:') && !id.includes('/ui/')));
  const output = join(root, 'dist/gameplay/scripts/main.js');
  const { message, label } = await import(pathToFileURL(output).href);

  assert.deepEqual(label, { translate: 'basic_ui.menu.title' });
  assert.equal(message, 'Hola Alex');
});

test('compiles a linked behavior declaration and registers it only on import', async (t) => {
  const root = await setup(t, 'basic-ui');
  const scripts = join(root, 'packs/gameplay/scripts');
  const main = join(scripts, 'main.ts');
  const bundle = join(root, 'dist/gameplay/scripts/main.js');

  await rm(join(root, 'packs/resources/ui'), { recursive: true });
  await writeFile(join(scripts, 'settings.ui.ts'), [
    "import manifest from '../manifest.json';",
    "export default { manifest, settings: { app: 'settings', compiled: './settings.tsx', name: 'My settings' } };",
  ].join('\n'));
  await writeFile(join(root, 'settings.tsx'), [
    "import { Panel, Screen, Text } from '@bedrock-core/ui-runtime';",
    'export function shape(app: { name: string }) {',
    '  return { settings: () => <Screen><Panel><Text>{app.name}</Text></Panel></Screen> };',
    '}',
  ].join('\n'));
  await writeFile(main, 'export const active = true;');
  successful(run(root, 'build'));
  assert.match(await readFile(join(root, '.bedrock-core/generated/ui/resources.d.ts'), 'utf8'), /basic_ui:settings/);
  assert.doesNotMatch(await readFile(bundle, 'utf8'), /basic_ui:settings/);

  await writeFile(main, "import settings from './settings.ui'; export default settings;");
  successful(run(root, 'build'));
  assert.match(await readFile(bundle, 'utf8'), /basic_ui:settings/);
  assert.deepEqual(await readdir(join(root, 'dist/gameplay/scripts')), ['main.js']);
});

test('routes behavior declarations to the matching namespace among linked resource packs', async (t) => {
  const root = await setup(t, 'library-ui');
  const bp = join(root, 'packs/shop/BP');
  const manifest = JSON.parse(await readFile(join(bp, 'manifest.json'), 'utf8'));
  const other = JSON.parse(await readFile(join(root, 'packs/lodge/RP/manifest.json'), 'utf8'));

  manifest.dependencies.unshift({ uuid: other.header.uuid, version: other.header.version });
  await writeFile(join(bp, 'manifest.json'), JSON.stringify(manifest));
  await writeFile(join(bp, 'scripts/settings.ui.ts'),
    "export default { settings: { app: 'settings', compiled: './settings.tsx' } };");
  await writeFile(join(root, 'settings.tsx'), [
    "import { Panel, Screen } from '@bedrock-core/ui-runtime';",
    'export function shape() { return { settings: () => <Screen><Panel /></Screen> }; }',
  ].join('\n'));
  await writeFile(join(bp, 'scripts/main.ts'), "import settings from './settings.ui'; export default settings;");
  successful(run(root, 'build'));

  const types = join(root, '.bedrock-core/generated/ui');

  assert.match(await readFile(join(types, 'shop_ui.d.ts'), 'utf8'), /shop:settings/);
  assert.doesNotMatch(await readFile(join(types, 'lodge_ui.d.ts'), 'utf8'), /:settings/);
  assert.match(await readFile(join(root, 'dist/shop/scripts/main.js'), 'utf8'), /shop:settings/);
  assert.doesNotMatch(await readFile(join(root, 'dist/lodge/scripts/main.js'), 'utf8'), /:settings/);
});

test('ports container host and screen metadata contracts under the RP layout', async (t) => {
  const root = await setup(t, 'basic-ui');
  const rp = join(root, 'packs/resources');
  const bp = join(root, 'packs/gameplay');
  const config = join(root, 'config.mts');

  await writeFile(config, (await readFile(config, 'utf8'))
    .replace('import { ui }', 'import { generator } from ' + JSON.stringify('@bedrock-core/builder-generator') + ';\nimport { ui }')
    .replace('ui()', 'generator(), ui({ testMetadata: true })'));
  await mkdir(join(bp, 'entities'), { recursive: true });
  await mkdir(join(bp, 'blocks'), { recursive: true });
  await writeFile(join(bp, 'entities/drawer.json.ts'), 'export default { \'minecraft:entity\': { description: { identifier: \'basic_ui:drawer\' } } };');
  await writeFile(join(bp, 'blocks/drawer.json'), JSON.stringify({ 'minecraft:block': { description: { identifier: 'basic_ui:drawer_block' } } }));

  for (const [name, prop] of [['entity', 'entity="basic_ui:drawer"'], ['block', 'block="basic_ui:drawer_block"'], ['virtual', 'virtual']]) {
    await writeFile(join(rp, 'ui/' + name + '.screen.tsx'),
      'import { Container } from \'@bedrock-core/ui-runtime\'; export default () => <Container ' + prop + ' />;');
  }

  await writeFile(join(rp, 'ui/feature.ui.ts'),
    'export default { manifest: { namespace: \'basic_ui\' }, fixture: { app: \'fixture\', compiled: \'./packs/resources/ui/feature.tsx\', name: \'Declared page\' } };');
  await writeFile(join(rp, 'ui/feature.tsx'), [
    'import { Panel, Screen, Text } from \'@bedrock-core/ui-runtime\';',
    'export function shape(app: { name: string }) {',
    '  return { declared: () => <Screen><Panel><Text>{app.name}</Text></Panel></Screen> };',
    '}',
  ].join('\n'));
  await writeFile(join(bp, 'scripts/main.ts'), 'export { SCREEN_KEYS, UI_REFERENCE } from \'@bedrock-core/generated/ui\';');
  const out = join(root, 'dist');
  const build = () => successful(run(root, 'build'));

  build();
  const read = (file: string) => readFile(join(out, file), 'utf8');
  const entity = JSON.parse(await read('gameplay/entities/drawer.json'))['minecraft:entity'];
  const block = JSON.parse(await read('gameplay/blocks/drawer.json'))['minecraft:block'];

  assert.equal(entity.description.properties['core:ui_layout'].type, 'int');
  assert.equal(entity.components['minecraft:inventory'].private, false);
  assert.ok(entity.components['minecraft:inventory'].inventory_size > 0);
  assert.ok(block.components['minecraft:block_entity'].container.slot_count > 0);
  assert.equal(block.description.states['core:ui_layout'][1], 'none');
  assert.match(await read('gameplay/scripts/main.js'), /basic_ui:declared/);
  assert.match(await readFile(join(root, '.bedrock-core/generated/ui/resources.d.ts'), 'utf8'), /"basic_ui:virtual": true/);
  const metadata = JSON.parse(await read('resources/bedrock-core/test-metadata.json'));

  assert.ok(metadata.screens.some(({ file }: { file: string }) => file.endsWith('/declared.json')));

  for (const file of metadata.files) {
    const bytes = await readFile(join(out, 'resources', file.path));

    assert.equal(file.sha256, createHash('sha256').update(bytes).digest('hex'));
  }

  assert.ok((await readdir(join(out, 'gameplay/items/core-ui/basic_ui'))).length > 0);
  const unchanged = await read('resources/ui/core-ui/screens/basic_ui/menu.json');

  await writeFile(join(rp, 'ui/menu.screen.tsx'),
    'import { Panel, Screen, Text } from \'@bedrock-core/ui-runtime\'; export const parameters = { item: true }; export default () => <Screen><Panel><Text>Invalid parameters</Text></Panel></Screen>;');
  const bad = run(root, 'build');

  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Invalid screen parameter contract/);
  assert.equal(await read('resources/ui/core-ui/screens/basic_ui/menu.json'), unchanged);
});

test('reuses unchanged screen layouts and invalidates a single edited input', async (t) => {
  const root = await setup(t, 'basic-ui');
  const status = () => Object.fromEntries(successful(run(root, 'build')).compilations
    .filter(({ id }: { id: string }) => id.startsWith('screen:resources:'))
    .map(({ id, status }: { id: string; status: string }) => [id, status]));

  assert.deepEqual(status(), { 'screen:resources:info': 'executed', 'screen:resources:menu': 'executed' });
  assert.deepEqual(status(), { 'screen:resources:info': 'cached', 'screen:resources:menu': 'cached' });
  const info = join(root, 'packs/resources/ui/info.screen.tsx');

  await writeFile(info, (await readFile(info, 'utf8')).replace('Second resource screen', 'Edited resource screen'));
  assert.deepEqual(status(), { 'screen:resources:info': 'executed', 'screen:resources:menu': 'cached' });
  await rm(info);
  assert.deepEqual(Object.keys(status()), ['screen:resources:menu']);
  await assert.rejects(readFile(join(root, 'dist/resources/ui/core-ui/screens/basic_ui/info.json')), { code: 'ENOENT' });
  assert.doesNotMatch(await readFile(join(root, '.bedrock-core/generated/ui/resources.d.ts'), 'utf8'), /basic_ui:info/);
});

test('retains the compiler?s proved callback and derived-value optimizations', async (t) => {
  const root = await setup(t, 'basic-ui');
  const screen = join(root, 'packs/resources/ui/optimized.screen.tsx');
  const authored = [
    'import { Button, Panel, Screen, Text, useState } from \'@bedrock-core/ui-runtime\';',
    'export function Row({ label }: { label: string }) { return <Text>{label}</Text>; }',
    'export function Handler({ onPress }: { onPress: () => void }) { return <Button onPress={onPress} />; }',
    'export function Events({ value }: { value: string }) { return <Handler onPress={() => value} />; }',
    'export function Derived({ prefix }: { prefix: string }) {',
    '  const [count] = useState(1);',
    '  const label = `${prefix}:${count}`;',
    '  return <Text>{label}</Text>;',
    '}',
    'export default () => <Screen><Panel><Row label="One" /></Panel></Screen>;',
  ].join('\n');

  await writeFile(screen, authored);
  await writeFile(join(root, 'packs/gameplay/scripts/main.ts'),
    'export { Row, Handler, Events, Derived } from \'../../resources/ui/optimized.screen.tsx\';');
  successful(run(root, 'build'));
  const output = await readFile(join(root, 'dist/gameplay/scripts/main.js'), 'utf8');

  assert.match(output, /@bedrock-core\/ui\/compiler\/pure/);
  assert.match(output, /@bedrock-core\/ui\/compiler\/callback-props/);
  assert.match(output, /__cacheCallback/);
  assert.match(output, /__cacheValue/);
  assert.equal(await readFile(screen, 'utf8'), authored);
});

test('compiles a library UI against each consuming pack and measures all shipped locales', async (t) => {
  const root = await setup(t, 'library-ui');
  const first = successful(run(root, 'build'));
  const dist = join(root, 'dist');
  const names = { lodge: 'Field notes', shop: 'The shopkeeper and travelling merchant journal' };
  const spanish = 'Cuaderno de observaciones';

  for (const [pack, english] of Object.entries(names)) {
    const key = pack + '.field.menu.title';
    const rp = join(dist, pack + '_ui');
    const screen = JSON.parse(await readFile(join(rp, 'ui/core-ui/screens', pack, 'journal.json'), 'utf8'));
    const labels = screen.screen.controls.map((control: Record<string, unknown>) => Object.values(control)[0]);

    assert.deepEqual(labels.slice(0, 2).map(({ text, localize }: { text: string; localize: boolean }) => [text, localize]), [
      ['Journal', false], [key, true],
    ]);
    // Lodge sizes to Spanish. Shop sizes to its longer English override.
    assert.equal(labels[1].size[0], pack === 'shop' ? 257 : 144);

    for (const [locale, expected] of [['en_US', english], ['es_ES', spanish]]) {
      const language = await readFile(join(rp, 'texts', locale + '.lang'), 'utf8');

      assert.ok(language.split(/\r?\n/).includes(key + '=' + expected));
      assert.equal(labels[2].localize, true);
      assert.ok(language.split(/\r?\n/).includes(labels[2].text + '=' + (locale === 'en_US' ? 'Page 1' : 'Hoja 1')));
      assert.doesNotMatch(language, /^field\.menu\.title=/m);
    }

    const { title, titleFor } = await import(pathToFileURL(join(dist, pack, 'scripts/main.js')).href);

    assert.deepEqual(title, { translate: key });
    assert.equal(titleFor('en_US'), english);
    assert.equal(titleFor('es_ES'), spanish);
    assert.equal(first.compilations.filter(({ id }: { id: string }) =>
      id.startsWith('files:' + pack + '_ui:i18n:')).length, 1);
  }

  const config = join(root, 'config.mts');

  await writeFile(config, (await readFile(config, 'utf8'))
    .replace('i18n()', 'i18n({ types: false })'));
  const explicit = successful(run(root, 'build'));

  assert.equal(explicit.compilations.filter(({ id }: { id: string }) => id.startsWith('files:shop_ui:i18n:')).length, 1);
  await assert.rejects(readFile(join(root, '.bedrock-core/generated/i18n/shop_ui/i18n.d.ts')), { code: 'ENOENT' });
});

test('warns at bare UI language keys and hand-written messages while accepting typed messages', async (t) => {
  const root = await setup(t, 'basic-ui');
  const path = join(root, 'packs/resources/ui/info.screen.tsx');

  await writeFile(path, [
    'import { Panel, Screen, Text as Label } from \'@bedrock-core/ui-runtime\';',
    'import { i18n } from \'../texts/index.ts\';',
    'const message = { rawtext: [{ translate: \'fixture.native\' }] };',
    'export default () => <Screen><Panel><Label>foo.bar.val</Label><Label>{message}</Label>',
    '<Label>{i18n.raw($ => $.menu.title)}</Label><Label>Ordinary text</Label></Panel></Screen>;',
  ].join('\n'));
  const result = run(root, 'build');

  successful(result);
  assert.match(result.stderr, /info\.screen\.tsx:4: Possible language key "foo\.bar\.val"/);
  assert.match(result.stderr, /info\.screen\.tsx:3: Hand-written RawMessage/);
  assert.equal(result.stderr.match(/use i18n\.raw/g)?.length, 2);
});
