import { isDeepStrictEqual } from 'node:util';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { isBehaviorPack } from '@bedrock-core/builder';
import type { Artifact, BuildHooks, BuildPlugin, EvaluatedModule, FileArtifact, FileRef, TransformHandler, PluginContext } from '@bedrock-core/builder';
import type { prepareUi, HostDefinition, ProtocolItem, Registration } from './compile.ts';
import { declaredApps, isRecord, type AppDeclaration } from './declarations.ts';
import { publishHosts } from './hosts.ts';
import { uiCompilerSourceRoot, uiModuleEnvironment, uiToolkitImports, uiTransforms } from './environment.ts';
import { clientStateSource } from './transforms/client-state.ts';

type Json = Extract<FileArtifact, { kind: 'json' }>['value'];
type Document = Record<string, Json>;
type Compilation = {
  documents: Record<string, Document>;
  hooks: { file: string; document: Document }[];
  languages: Record<string, Record<string, string>>;
  registrations: Record<string, Registration[]>;
  hosts: HostDefinition[];
  items: Record<string, ProtocolItem[]>;
  screensMetadata: { file: string; source: string; metadata: Json }[];
  keys: string[];
};

const slash = (path: string): string => path.replaceAll('\\', '/');

function dependencyKey(entries: ReadonlyMap<string, EvaluatedModule>, input: string): unknown | undefined {
  const pending = [slash(input)];
  const seen = new Map<string, string>();

  while (pending.length) {
    const id = pending.pop()!;

    if (seen.has(id)) { continue; }

    const module = entries.get(id);

    if (!module || (module.external && !id.startsWith('@minecraft/')) || (module.dynamic && !id.includes('/node_modules/'))) {
      return undefined;
    }

    seen.set(id, module.digest);
    pending.push(...module.imports.map(slash));
  }

  return [...seen].sort(([a], [b]) => a.localeCompare(b));
}

type Languages = Record<string, Record<string, string>>;

function mergeLanguages(base: unknown, additions: unknown[]): Languages {
  const result: Languages = Object.create(null);

  for (const tables of [base, ...additions]) {
    if (!tables) { continue; }

    if (!isRecord(tables)) { throw new Error('Invalid UI language tables'); }

    for (const [locale, entries] of Object.entries(tables)) {
      if (!isRecord(entries)) { throw new Error('Invalid UI language table: ' + locale); }

      const table = result[locale] ??= Object.create(null);

      for (const [key, value] of Object.entries(entries)) {
        if (typeof value !== 'string' || (Object.hasOwn(table, key) && table[key] !== value)) {
          throw new Error('Conflicting UI translation: ' + locale + '/' + key);
        }

        table[key] = value;
      }
    }
  }

  return result;
}

function registrationId(pack: string, path: string): `virtual:${string}` {
  return `virtual:ui/${pack}/${path}`;
}

function hookDocument(existing: Document | undefined, incoming: Document, file: string): Document {
  if (!existing) {
    return incoming;
  }

  if (existing.namespace !== incoming.namespace) {
    throw new Error(file + ' has an incompatible UI namespace');
  }

  const merged = { ...existing };

  for (const [name, value] of Object.entries(incoming)) {
    if (name === 'namespace' || !Object.hasOwn(merged, name)) {
      merged[name] = value;
      continue;
    }

    const current = merged[name];

    if (!current || typeof current !== 'object' || Array.isArray(current)
      || !value || typeof value !== 'object' || Array.isArray(value)
      || 'type' in current || 'controls' in current || 'type' in value || 'controls' in value) {
      throw new Error(file + ' has a conflicting UI definition for ' + name);
    }

    const { modifications: previous = [], ...properties } = current;
    const { modifications: next = [], ...additions } = value;

    if (!Array.isArray(previous) || !Array.isArray(next)
      || Object.entries(additions).some(([key, data]) => Object.hasOwn(properties, key) && !isDeepStrictEqual(properties[key], data))) {
      throw new Error(file + ' has conflicting UI modifications for ' + name);
    }

    const modifications = [...previous, ...next.filter(value => !previous.some(item => isDeepStrictEqual(value, item)))];

    merged[name] = { ...properties, ...additions, modifications };
  }

  return merged;
}

function attachRegistration(code: string, file: FileRef, module: string, { parseSync, RolldownMagicString }: PluginContext['javascript']): ReturnType<TransformHandler> {
  const { program } = parseSync(file.absolutePath, code);
  const output = new RolldownMagicString(code);
  let name = '__builderScreen';

  while (code.includes(name)) {
    name += '_';
  }

  const exported = program.body.find(node => node.type === 'ExportDefaultDeclaration');

  if (exported?.type !== 'ExportDefaultDeclaration') {
    throw new Error(file.path + ' must default-export a screen or record of screens');
  }

  const declaration = exported.declaration;
  const direct = (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') && declaration.id
    ? declaration.id.name
    : undefined;

  if (!direct) {
    output.overwrite(exported.start, declaration.start, 'const ' + name + ' = ');
    output.append('\nexport default ' + name + ';\n');
  }

  output.append('\nimport { register as ' + name + 'Register } from ' + JSON.stringify(module)
    + ';\n' + name + 'Register(' + (direct ?? name) + ');\n');

  return { code: output.toString(), map: output.generateMap({ source: file.absolutePath, includeContent: true }) };
}

function isVirtualModule(id: unknown): id is `virtual:${string}` {
  return typeof id === 'string' && id.startsWith('virtual:');
}

function navigationRegistration(records: Registration[], apps: { app: AppDeclaration; manifest: unknown }[], localeImport: string[]): string {
  const live = records.filter(record => record.route !== undefined && !record.static);
  const routes = [...new Set(live.map(record => record.route!))];
  const imports = new Set(routes.map(route => Math.floor(route / 2)));

  return [
    'import { registerStaticScreens, registerScreenMetadata, registerCompiledScreen, registerContainerLooks } from \'@bedrock-core/ui-runtime\';',
    ...localeImport,
    ...[...imports].map(index => 'import * as App' + index + ' from ' + JSON.stringify(apps[index].app.compiled) + ';'),
    ...routes.map((route) => {
      const index = Math.floor(route / 2);
      const { app, manifest } = apps[index];

      return 'const Route' + route + ' = App' + index + (route % 2 === 0
        ? '.default;'
        : '.shape(' + JSON.stringify(app) + ', ' + JSON.stringify(manifest) + ');');
    }),
    'export const UI_REFERENCE = ' + JSON.stringify(records.flatMap(record => record.static ? [record.static] : [])) + ';',
    'registerStaticScreens(UI_REFERENCE);',
    'for (const record of ' + JSON.stringify(records.map(({ record }) => ({ key: record.key, kind: record.kind, parameters: record.parameters })))
    + ') registerScreenMetadata(record);',
    ...live.map(({ record, route, member, looks, texts }, index) => {
      const name = 'Screen' + index;
      const component = 'Route' + route + (member === undefined ? '' : '[' + JSON.stringify(member) + ']');

      return 'const ' + name + ' = ' + component + ';\n' + (localeImport.length ? 'bind(' + name + ');\n' : '')
        + (record.title !== undefined || record.kind === 'virtual'
          ? 'registerCompiledScreen(' + name + ', ' + JSON.stringify(record) + ');'
          : 'registerScreenMetadata(' + JSON.stringify(record) + ', ' + name + ');\n'
            + 'registerContainerLooks(' + name + ', ' + JSON.stringify(looks) + ', ' + JSON.stringify(texts) + ');');
    }),
  ].join('\n');
}

export interface UiOptions {
  /** RP-relative screen globs. Defaults to .screen.tsx modules under ui/. */
  screens?: string[];
  testMetadata?: boolean;
  stamp?: boolean;
  cache?: boolean;
}

function linkedDeclarations(api: PluginContext): Map<string, FileRef[]> {
  const declarations = new Map<string, FileRef[]>();

  for (const owner of api.packs.filter(isBehaviorPack)) {
    const files = owner.files.filter(file => file.path.startsWith('scripts/') && file.path.endsWith('.ui.ts'));

    if (!files.length) { continue; }

    const linked = api.selectedPacks.filter(pack => owner.dependencies.includes(pack.id));
    const targets = linked.length > 1 ? linked.filter(pack => pack.namespace === owner.namespace) : linked;

    if (targets.length !== 1) {
      throw new Error('UI declarations in ' + owner.id + ' need one linked resource pack. For multiple links, match the behavior pack namespace.');
    }

    const id = targets[0].id;

    declarations.set(id, [...declarations.get(id) ?? [], ...files]);
  }

  return declarations;
}

export function ui(options: UiOptions = {}): BuildPlugin {
  return {
    name: 'ui', filter: { kind: 'resource' },
    requires: { before: ['i18n'] },
    configResolved(api): BuildHooks {
      if (!api.javascript) { throw new Error('@bedrock-core/ui-compiler requires Builder with the shared Rolldown plugin API'); }

      const registrations = new Map<string, { pack: string; path: string }>();
      const declarationPacks = new Map<string, string>();
      const behaviorDeclarations = linkedDeclarations(api);
      const resources = new Set<string>();
      const pendingHosts = new Map<string, { owners: typeof api.packs; hosts: HostDefinition[]; items: Record<string, ProtocolItem[]> }>();

      const writtenItems = new Set<string>();

      const finalize: BuildHooks['finalize'] = async (context) => {
        const pending = pendingHosts.get(context.pack.id);

        if (pending) {
          await publishHosts(context, pending.owners, pending.hosts, pending.items, writtenItems);
        }
      };

      const resolveId: BuildHooks['resolveId'] = {
        filter: { kind: 'behavior' }, includeLinked: true,
        async handler(source, importer) {
          // Runtime state, including the active render fiber, is shared by the project and its screen libraries.
          const fallback = uiModuleEnvironment.fallbackModules[source];

          if (fallback) {
            return await this.resolve(source, join(api.root, 'package.json'), { skipSelf: true }) ?? fallback;
          }

          if (source !== '@bedrock-core/generated/ui') { return null; }

          const ids = await Promise.all([...resources].sort().map(async (pack) => {
            const module = 'virtual:ui/navigation/' + pack;

            return await this.resolve(module, importer, { skipSelf: true }) ? module : undefined;
          }));

          return '\0builder:ui-navigation:' + JSON.stringify(ids.filter(Boolean));
        },
      };
      const load: BuildHooks['load'] = {
        filter: { kind: 'behavior' }, includeLinked: true,
        handler(id) {
          const prefix = '\0builder:ui-navigation:';

          if (!id.startsWith(prefix)) { return null; }

          const ids: unknown = JSON.parse(id.slice(prefix.length));

          if (!Array.isArray(ids) || !ids.every((item): item is string => typeof item === 'string')) { return null; }

          return [
            ...ids.map((module, index) => 'import * as R' + index + ' from ' + JSON.stringify(module) + ';'),
            'export const SCREEN_KEYS = [' + ids.map((_, index) => '...R' + index + '.SCREEN_KEYS').join(',') + '];',
            'export const UI_REFERENCE = [' + ids.map((_, index) => '...R' + index + '.UI_REFERENCE').join(',') + '];',
            'export const UI_NAMESPACE = ' + (ids.length === 1 ? 'R0.UI_NAMESPACE' : 'undefined') + ';',
          ].join('\n');
        },
      };

      const inspectValues = process.env.BEDROCK_CORE_UI_ANALYZE === '1';

      const targets = ['build-time', 'runtime'] as const;
      const rolldown = targets.map(target => ({
        plugin: clientStateSource(), filter: { target }, includeLinked: target === 'runtime',
      }));
      const transform: BuildHooks['transform'] = [...targets.map(target => ({
        ...uiTransforms(api.root, target), includeLinked: target === 'runtime',
      })), {
        includeLinked: true, filter: { kind: 'behavior', id: /\.[jt]sx?$/ },
        handler(code, id, context): ReturnType<TransformHandler> {
          const file = { absolutePath: id, path: relative(api.root, id).replaceAll('\\', '/') };
          const path = id.replaceAll('\\', '/');
          const declaration = declarationPacks.get(path);

          if (declaration && context.pack.dependencies.includes(declaration)) {
            return code + '\nimport ' + JSON.stringify('virtual:ui/authored/' + declaration) + ';';
          }

          const screen = registrations.get(path);

          if (!screen) {
            return null;
          }

          if (!context.pack.dependencies.includes(screen.pack)) {
            throw new Error('Pack ' + context.pack.id + ' must depend on UI resource pack ' + screen.pack);
          }

          return attachRegistration(code, file, registrationId(screen.pack, screen.path), api.javascript);
        },
      }];

      const buildPack: BuildHooks['buildPack'] = {
        filter: { id: [...options.screens ?? ['ui/**/*.screen.tsx'], 'ui/**/*.ui.ts', 'manifest.*'] }, readManifests: true,
        artifacts: pack => ({ imports: ['i18n:' + pack.id + ':bundle', 'i18n:' + pack.id + ':languages'],
          importPrefixes: ['ui:screens:' + pack.id + ':'], producesPrefixes: ['ui:translations:' + pack.id + ':'] }),
        async handler(pack) {
          const file = this.files[0];

          const authoredSources = this.files.filter(source => source.path.startsWith('ui/') || !/^manifest\./.test(source.path))
            .sort((a, b) => a.path.localeCompare(b.path));
          const groups = this.importedArtifacts.filter(id => id.startsWith('ui:screens:' + pack.id + ':')).map((id) => {
            const group = this.readArtifact(id);

            if (!isRecord(group) || typeof group.compiled !== 'string' || typeof group.app !== 'string' || typeof group.source !== 'string') {
              throw new Error('Invalid UI screen contribution: ' + id);
            }

            const registration = group.registration;

            if (registration !== undefined && !isVirtualModule(registration)) {
              throw new Error('Invalid UI registration module: ' + id);
            }

            return { app: { app: group.app, compiled: group.compiled, definition: group.definition }, manifest: {}, source: group.source, registration,
              languages: group.languages, defaultLocale: group.defaultLocale };
          });

          const linked = behaviorDeclarations.get(pack.id) ?? [];

          if (!authoredSources.length && !linked.length && !groups.length) { return undefined; }

          this.consume(authoredSources.map(source => source.absolutePath));
          const namespace = pack.namespace;

          if (!namespace || !/^[a-z0-9_]+$/.test(namespace) || namespace === 'minecraft') {
            throw new Error('Pack ' + pack.id + ' needs an addon namespace for UI screens');
          }

          const sourceOf = (path: string): FileRef | undefined => pack.files.find(source =>
            source.path.replace(/\.json(?:c|5)$/i, '.json') === path);

          const readDocument = async (path: string): Promise<Document | undefined> => {
            const source = sourceOf(path);

            if (!source) {
              return undefined;
            }

            const value = await this.readJson(source);

            if (value === null || typeof value !== 'object' || Array.isArray(value)) {
              throw new Error(path + ' must be a JSON object');
            }

            return value;
          };

          const sources = authoredSources.filter(source => !source.path.endsWith('.ui.ts'));
          const declarations = [...authoredSources.filter(source => source.path.endsWith('.ui.ts')), ...linked];

          if (authoredSources.some(source => !source.path.startsWith('ui/') || !/\.[jt]sx?$/.test(source.path))) {
            throw new Error('UI screen modules must be under the resource pack ui/ directory: ' + pack.id);
          }

          const textures = Object.fromEntries(await Promise.all(pack.files.filter(source =>
            /^textures\/.*\.json(?:c|5)?$/i.test(source.path)).map(async source =>
            [source.path.replace(/\.json(?:c|5)?$/i, ''), await this.readJson(source)])));
          const declarationInputs = await Promise.all(declarations.map(async (declaration) => {
            // File contexts are pack-local. Import a linked declaration through the RP's evaluation entry.
            const evaluated = declaration.path.startsWith('scripts/')
              ? await this.evaluateModule(file, {
                  ...uiModuleEnvironment, entryCode: 'export { default } from ' + JSON.stringify(declaration.absolutePath) + ';',
                })
              : await this.evaluateModule(declaration, uiModuleEnvironment);

            this.consume(evaluated.inputs.filter(path => /\.[cm]?tsx?$/.test(path)));

            return declaredApps(evaluated.value, api.root);
          }));
          const apps = declarationInputs.flatMap(({ apps, manifest }, index) =>
            apps.map(app => ({ app, manifest, source: declarations[index].path })));

          apps.push(...groups);
          const translationId = 'i18n:' + pack.id + ':bundle';
          const base = this.readArtifact(translationId, { optional: true });
          const languages = this.readArtifact('i18n:' + pack.id + ':languages', { optional: true });
          const extra = groups.map(group => group.languages);
          const tables = groups.length ? mergeLanguages(languages, extra) : languages;
          const bundleFor = (selected: typeof groups): Json | undefined => selected.length
            ? {
                ...(isRecord(base) ? base : { namespace, defaultLocale: selected[0].defaultLocale ?? 'en_US', libs: [], locales: {}, args: {} }),
                extra: mergeLanguages(isRecord(base) ? base.extra : undefined, selected.map(group => group.languages)),
              }
            : base;
          const translations = bundleFor(groups);
          const { value, inputs, modules } = await this.evaluateModule(authoredSources[0] ?? file, {
            ...uiModuleEnvironment, moduleGraph: options.cache !== false,
            entryCode: [
              ...sources.map((screen, index) => 'import * as Screen' + index + ' from ' + JSON.stringify(screen.absolutePath) + ';'),
              ...apps.map(({ app }, index) => 'import * as App' + index + ' from ' + JSON.stringify(app.compiled) + ';'),
              ...uiToolkitImports,
              ...(translations
                ? [
                    groups.length ? 'const translations = ' + JSON.stringify(translations) + ';' : 'import translations from ' + JSON.stringify('virtual:artifact/' + translationId) + ';',
                    groups.length ? 'const languages = ' + JSON.stringify(tables) + ';' : 'import languages from ' + JSON.stringify('virtual:artifact/i18n:' + pack.id + ':languages') + ';',
                  ]
                : []),
              'export default prepareUi([' + [
                ...sources.map((screen, index) => '{path:' + JSON.stringify(screen.path)
                  + ',name:' + JSON.stringify(screen.path.split('/').at(-1)!.replace(/(?:\.screen)?\.[jt]sx?$/, '')) + ',module:Screen' + index + '}'),
                ...apps.flatMap(({ app, manifest, source }, index) => [
                  '{path:' + JSON.stringify(source) + ',name:' + JSON.stringify(app.app) + ',declaration:true,route:' + index * 2 + ',module:App' + index + '}',
                  '...(App' + index + '.shape ? [{path:' + JSON.stringify(source) + ',name:"",declaration:true,route:' + (index * 2 + 1) + ',module:{default:App' + index
                  + '.shape(' + JSON.stringify(app) + ',' + JSON.stringify(manifest) + ')}}] : [])',
                ]),
              ].join(',')
              + '], ' + JSON.stringify(namespace) + ', ' + (translations ? 'languages' : '{}')
              + ', { compiler, runtime, ui, i18n }, ' + JSON.stringify({ testMetadata: options.testMetadata, textures })
              + ', ' + (translations ? 'translations' : 'undefined') + ');',
            ].join('\n'),
          });

          this.consume(inputs.filter(path => path.replaceAll('\\', '/').startsWith(pack.root.replaceAll('\\', '/') + '/ui/')
            && /\.[cm]?tsx?$/.test(path)));
          // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The generated entry returns prepareUi's exact result.
          const prepared = value as ReturnType<typeof prepareUi>;
          const sourcePaths = new Map(sources.map(source => [source.path, source.absolutePath]));
          const graph = modules && new Map(Object.entries(modules).map(([id, module]) => [slash(id), module]));
          const toolkit = graph && [...graph].filter(([id]) => id.includes('/node_modules/') || id.startsWith(slash(uiCompilerSourceRoot)))
            .map(([id, module]) => [id, module.digest]).sort();
          const environment = createHash('sha256').update(JSON.stringify([namespace, toolkit, prepared.environment, options, textures])).digest('hex');
          const layouts = await Promise.all(prepared.tasks.map((task) => {
            const source = sourcePaths.get(task.path);
            const key = !task.declaration && graph && source ? dependencyKey(graph, source) : undefined;

            return inspectValues || key === undefined
              ? task.render()
              : this.reuse('screen:' + pack.id + ':' + task.name,
                  [environment, key], task.render);
          }));
          // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- The linker returns JSON-compatible pack documents.
          const compiled = prepared.link(layouts) as Compilation;
          const documents = compiled.documents;

          for (const path of Object.keys(documents)) {
            if (sourceOf(path)) {
              throw new Error('Generated UI output conflicts with authored ' + path + ' in ' + pack.id);
            }
          }

          for (const { file, document } of compiled.hooks) {
            documents[file] = hookDocument(await readDocument(file), document, file);
          }

          if (options.stamp) {
            const hash = createHash('sha256').update(JSON.stringify(documents)).digest('hex').slice(0, 6);

            documents['ui/core-ui/screens/' + namespace + '/core_build.json'] = {
              namespace: namespace + '_ui_build', stamp: { type: 'label', text: 'ui ' + hash, localize: false,
                font_size: 'small', color: [1, 1, 0], shadow: true, size: ['default', 'default'],
                anchor_from: 'top_left', anchor_to: 'top_left', offset: [2, 2], layer: 50 },
            };
            const hud = 'ui/hud_screen.json';

            documents[hud] = hookDocument(documents[hud] ?? await readDocument(hud), { namespace: 'hud', root_panel: {
              modifications: [{ array_name: 'controls', operation: 'insert_back',
                value: [{ ['core_build_stamp@' + namespace + '_ui_build.stamp']: {} }] }],
            } }, hud);
          }

          const defs = await readDocument('ui/_ui_defs.json') ?? {};
          const declared = defs.ui_defs ?? [];

          if (!Array.isArray(declared) || declared.some(path => typeof path !== 'string')) {
            throw new Error(pack.id + ' ui/_ui_defs.json must contain a ui_defs array of paths');
          }

          documents['ui/_ui_defs.json'] = { ...defs, ui_defs: [...new Set([...declared, ...Object.keys(documents)])] };
          const output: Artifact[] = Object.entries(documents).map(([path, value]) =>
            ({ kind: 'json', pack: pack.id, path, value, pretty: this.pretty, replaceSource: true }));

          const authoredId = `virtual:ui/authored/${pack.id}` as const;
          const groupRegistrations = new Map<string, { id: `virtual:${string}`; records: Registration[]; groups: typeof groups }>();
          const authored = { id: authoredId, records: [] as Registration[], groups: groups.filter(group => !group.registration) };

          for (const group of groups) {
            if (group.registration) {
              groupRegistrations.set(group.source, { id: group.registration, records: [], groups: [group] });
            }
          }

          for (const [path, records] of Object.entries(compiled.registrations)) {
            (groupRegistrations.get(path) ?? authored).records.push(...records);
          }

          const batches = [authored, ...groupRegistrations.values()].map((batch) => {
            const bundle = bundleFor(batch.groups);
            const id = batch.groups.length ? 'ui:translations:' + pack.id + ':' + batch.id : translationId;

            if (bundle && batch.groups.length) { output.push({ kind: 'intermediate', id, value: bundle }); }

            const localeModule = `virtual:ui/translations/${batch.id}` as const;
            const localeImport = bundle ? ['import { bind } from ' + JSON.stringify(localeModule) + ';'] : [];

            return { ...batch, bundleId: bundle ? id : undefined, localeModule, localeImport };
          });

          const consumers = api.packs.filter(owner => isBehaviorPack(owner) && owner.dependencies.includes(pack.id));

          if (compiled.hosts.length) { pendingHosts.set(pack.id, { owners: consumers, hosts: compiled.hosts, items: compiled.items }); }

          output.push({ kind: 'declaration', path: 'ui/' + pack.id.replace(/[^\w-]/g, '_') + '.d.ts', content: [
            'declare module \'@bedrock-core/navigation\' {',
            '  interface ScreenKeys {',
            ...compiled.keys.sort().map(key => '    ' + JSON.stringify(key) + ': true;'),
            '  }', '}', 'export {};', '',
          ].join('\n') });

          if (options.testMetadata) {
            output.push({ kind: 'json', pack: pack.id, path: 'bedrock-core/test-metadata.json',
              pretty: { indent: 'space', size: 2 }, fingerprint: 'ui/**/*.json',
              value: { schemaVersion: 1, producer: '@bedrock-core/ui-compiler', screens: compiled.screensMetadata } });
          }

          for (const [locale, entries] of Object.entries(compiled.languages)) {
            output.push({ kind: 'lang', pack: pack.id, locale, entries });
          }

          for (const owner of consumers) {
            for (const batch of batches) {
              if (batch.bundleId) {
                output.push({ kind: 'module', pack: owner.id, id: batch.localeModule, code: [
                  'import { createI18n } from \'@bedrock-core/i18n\';',
                  'import { registerScreenTranslations } from \'@bedrock-core/ui-runtime\';',
                  'import bundle from ' + JSON.stringify('virtual:artifact/' + batch.bundleId) + ';',
                  'const instance = createI18n(bundle, { asDefault: false });',
                  'export const bind = screen => registerScreenTranslations(screen, instance);',
                ].join('\n') });
              }

              output.push({ kind: 'module', pack: owner.id, id: batch.id, code: navigationRegistration(batch.records, apps, batch.localeImport) });
            }

            output.push({ kind: 'module', pack: owner.id, id: `virtual:ui/navigation/${pack.id}`, code: [
              ...batches.map((batch, index) => 'import * as R' + index + ' from ' + JSON.stringify(batch.id) + ';'),
              'export const UI_NAMESPACE = ' + JSON.stringify(namespace) + ';',
              'export const SCREEN_KEYS = ' + JSON.stringify(compiled.keys) + ';',
              'export const UI_REFERENCE = [' + batches.map((_, index) => '...R' + index + '.UI_REFERENCE').join(',') + '];',
            ].join('\n') });

            for (const [path, records] of Object.entries(compiled.registrations)) {
              const { localeImport } = batches.find(batch => batch.id === (groupRegistrations.get(path) ?? authored).id)!;

              output.push({ kind: 'module', pack: owner.id, id: registrationId(pack.id, path), code: [
                'import { registerCompiledScreen, registerContainerLooks, registerScreenMetadata, registerStaticScreens } from \'@bedrock-core/ui-runtime\';',
                ...localeImport,
                'export function register(exported) {',
                '  for (const { member, record, looks, texts, static: data } of ' + JSON.stringify(records) + ') {',
                '    const screen = member === undefined ? exported : exported[member];',
                ...(localeImport.length ? ['    bind(screen);'] : []),
                '    if (data) registerStaticScreens([data]);',
                '    if (record.title !== undefined || record.kind === "virtual") registerCompiledScreen(screen, record);',
                '    else { registerScreenMetadata(record, screen); registerContainerLooks(screen, looks, texts); }',
                '  }',
                '}',
              ].join('\n') });
            }
          }

          resources.add(pack.id);

          for (const declaration of declarations) {
            declarationPacks.set(declaration.absolutePath.replaceAll('\\', '/'), pack.id);
          }

          for (const screen of sources) {
            registrations.set(screen.absolutePath.replaceAll('\\', '/'), { pack: pack.id, path: screen.path });
          }

          return output;
        },
      };

      return { finalize, resolveId, load, rolldown, transform, buildPack };
    },
  };
}

export default ui;
