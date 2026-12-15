import type { CompiledFormScreen, CompiledScreen } from '../index.ts';
import type { FunctionComponent } from '@bedrock-core/ui-runtime';
import type { CompiledUiPack } from '../index.ts';
import { isRecord } from './declarations.ts';
type Toolkit = {
  compiler: typeof import('../index.ts');
  runtime: typeof import('@bedrock-core/ui-runtime/compile');
  ui: typeof import('@bedrock-core/ui-runtime');
  i18n: typeof import('@bedrock-core/i18n');
};

export type HostDefinition = { name: string; namespace: string } & (
  { kind: 'virtual' } | { kind: 'block' | 'entity'; type: string; layoutId: number; size: number;
    layoutProperty: string; maxLayout: number; blockSlotLimit: number; }
);

export interface ProtocolItem {
  role: string;
  document: unknown;
}

export interface CompileOptions {
  testMetadata?: boolean;
  textures?: Record<string, unknown>;
}

export interface ScreenSource {
  path: string;
  name: string;
  module: { default?: unknown; parameters?: unknown };
  declaration?: boolean;
  route?: number;
}

export interface Registration {
  member?: string;
  record: Record<string, unknown>;
  route?: number;
  looks?: unknown;
  texts?: unknown;
  static?: { key: string; title: string; values: unknown; actions: unknown };
}

type Layout = CompiledScreen | CompiledFormScreen;
type Languages = Record<string, Record<string, string>>;
type CompileTask = { name: string; path: string; declaration?: boolean; render(): Layout };
type LinkedUi = {
  documents: Record<string, unknown>;
  hooks: CompiledUiPack['hooks'];
  languages: Languages;
  registrations: Record<string, Registration[]>;
  hosts: HostDefinition[];
  items: Record<string, ProtocolItem[]>;
  screensMetadata: { file: string; source: string; metadata: unknown }[];
  keys: string[];
};
interface PreparedUi {
  tasks: CompileTask[];
  link(screens: Layout[]): LinkedUi;
  environment: { tables: Languages; defaultLocale?: string };
}

function isComponent(value: unknown): value is FunctionComponent {
  return typeof value === 'function';
}

export function prepareUi(sources: ScreenSource[], namespace: string, tables: Languages,
  toolkit: Toolkit, options: CompileOptions = {}, bundle?: import('@bedrock-core/i18n').I18nBundle): PreparedUi {
  const { buildUiPack, compileFormScreen, compileScreen } = toolkit.compiler;
  const { buildScreenTree, hostFor, protocolItemDefinitions, setBuildLocales, LAYOUT_PROPERTY, MAX_LAYOUT, BLOCK_SLOT_LIMIT } = toolkit.runtime;
  const { isScreenMetadata } = toolkit.ui;
  const instance = bundle && toolkit.i18n.createI18n(bundle, { asDefault: false });

  setBuildLocales(Object.keys(tables).length ? { defaultLocale: bundle?.defaultLocale ?? 'en_US', tables } : undefined);

  const sourcesByName = new Map<string, { path: string; member?: string; parameters?: unknown; route?: number }>();
  const tasks: CompileTask[] = [];

  for (const source of sources) {
    const exported = source.module.default;
    const collection = isRecord(exported);
    const components: [string, unknown][] = collection ? Object.entries(exported) : [[source.name, exported]];

    if (!components.length || (source.declaration && exported === undefined)) {
      if (source.declaration) { continue; }

      throw new Error(source.path + ' has no screens');
    }

    if (collection && source.module.parameters !== undefined
      && (!isRecord(source.module.parameters)
        || Object.keys(source.module.parameters).some(name => !Object.hasOwn(exported, name)))) {
      throw new Error(source.path + ': a screen collection exports parameter contracts by screen name');
    }

    for (const [name, component] of components) {
      if (!/^[a-zA-Z0-9_-]+$/.test(name) || name.toLowerCase() === 'faces' || sourcesByName.has(name.toLowerCase())) {
        throw new Error(source.path + ': invalid or duplicate UI screen name ' + name);
      }

      if (!isComponent(component)) {
        throw new Error(source.path + ' must default-export a screen or a record of screens');
      }

      const parameters = collection && isRecord(source.module.parameters)
        ? source.module.parameters[name]
        : source.module.parameters;

      if (parameters !== undefined && !isScreenMetadata({ key: namespace + ':' + name, kind: 'custom', parameters })) {
        throw new Error('Invalid screen parameter contract for ' + name);
      }

      sourcesByName.set(name.toLowerCase(), { path: source.path, member: collection ? name : undefined, parameters, route: source.route });
      const screen = component;

      toolkit.runtime.registerBuildScreenKey(screen, namespace + ':' + name);

      if (instance) { toolkit.ui.registerScreenTranslations(screen, instance); }

      const spec = {
        name, namespace, testMetadata: options.testMetadata === true,
        readTextureMetadata: (texture: string): unknown => options.textures?.[texture.replaceAll('\\', '/')],
      };

      tasks.push({
        name, path: source.path, declaration: source.declaration,
        render(): Layout {
          const tree = buildScreenTree(screen);
          const data = hostFor(tree).id === 'chest' ? compileScreen(screen, spec, undefined, tree) : compileFormScreen(screen, spec, tree);
          const { face, ...portable } = data;

          if ('entries' in portable) { delete (portable as Partial<CompiledFormScreen>).entries; }

          // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Pack linking uses the portable screen fields.
          return portable as typeof data;
        },
      });
    }
  }

  function link(screens: Layout[]): LinkedUi {
    const linked = buildUiPack(screens, namespace);
    const registrations: Record<string, Registration[]> = {};
    const languages: Record<string, Record<string, string>> = {};
    const documents: Record<string, unknown> = {};
    const faces: Record<string, unknown> = {};
    const items: Record<string, ProtocolItem[]> = {};
    const hosts: HostDefinition[] = [];
    const screensMetadata: { file: string; source: string; metadata: unknown }[] = [];
    const keys: string[] = [];
    const base = 'ui/core-ui/screens/' + namespace + '/';

    for (const screen of linked.screens) {
      const source = sourcesByName.get(screen.name.toLowerCase())!;
      const record = {
        key: namespace + ':' + screen.name, kind: 'host' in screen ? screen.host.kind : screen.kind,
        ...(source.parameters === undefined ? {} : { parameters: source.parameters }),
      };

      keys.push(record.key);
      const table = !('host' in screen) && (!source.parameters || !Object.keys(source.parameters).length) ? screen.table : undefined;
      const registration: Registration = 'host' in screen
        ? { member: source.member, record: { ...screen.registration, ...record }, looks: screen.looks, texts: screen.texts }
        : { member: source.member, record: { ...record, title: screen.title, snapshot: screen.snapshot },
            ...(table === undefined
              ? {}
              : { static: { key: record.key, title: screen.title, values: table.values, actions: table.actions,
                  ...screen.snapshot.transitions && { transitions: screen.snapshot.transitions } } }) };

      (registrations[source.path] ??= []).push({ ...registration, route: source.route });

      if ('host' in screen) {
        const itemNamespace = screen.host.kind === 'virtual' ? screen.addon : screen.host.type.split(':')[0];

        items[itemNamespace] ??= protocolItemDefinitions(itemNamespace);
        const identity = { name: screen.name, namespace: itemNamespace };

        hosts.push(screen.host.kind === 'virtual'
          ? { ...identity, kind: 'virtual' }
          : {
              ...identity, kind: screen.host.kind, type: screen.host.type, layoutId: screen.layoutId,
              size: screen.allocation.size, layoutProperty: LAYOUT_PROPERTY, maxLayout: MAX_LAYOUT, blockSlotLimit: BLOCK_SLOT_LIMIT,
            });
      }

      for (const [locale, entries] of Object.entries(screen.lang)) {
        Object.assign(languages[locale] ??= {}, entries);
      }

      for (const [name, face] of Object.entries(screen.faces)) {
        if (Object.hasOwn(faces, name) && JSON.stringify(faces[name]) !== JSON.stringify(face)) {
          throw new Error('UI face ' + name + ' differs between screens');
        }

        faces[name] = face;
      }

      const file = base + screen.name + '.json';

      documents[file] = screen.document;

      if (options.testMetadata) {
        if (!screen.testMetadata) {
          throw new Error('The installed UI compiler does not support testMetadata');
        }

        screensMetadata.push({ file, source: source.path, metadata: screen.testMetadata });
      }
    }

    documents[base + 'faces.json'] = { namespace: linked.screens[0]?.facesNamespace ?? namespace + '_faces', ...faces };

    for (const { file, document } of linked.documents) {
      documents[file] = document;
    }

    return { documents, hooks: linked.hooks, languages, registrations, hosts, items, screensMetadata, keys };
  }

  return { tasks, link, environment: { tables, defaultLocale: bundle?.defaultLocale } };
}
