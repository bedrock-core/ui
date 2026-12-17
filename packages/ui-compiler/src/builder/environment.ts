import { fileURLToPath } from 'node:url';
import type { TransformOptions } from '@bedrock-core/builder';
import { transformUi } from './transforms/index.ts';

const source = import.meta.url.endsWith('.ts') ? new URL('./', import.meta.url) : new URL('../../src/builder/', import.meta.url);

export const uiCompilerSourceRoot = fileURLToPath(new URL('../', source));
export const uiCompileEntry = fileURLToPath(new URL('./compile.ts', source));

export const uiModuleEnvironment = {
  fallbackModules: Object.fromEntries([
    '@bedrock-core/ui', '@bedrock-core/ui/jsx-runtime', '@bedrock-core/ui/jsx-dev-runtime',
    '@bedrock-core/ui-runtime', '@bedrock-core/ui-runtime/compile',
    '@bedrock-core/ui-runtime/jsx-runtime', '@bedrock-core/ui-runtime/jsx-dev-runtime',
    '@bedrock-core/i18n',
  ].map((name) => {
    const target = name.replace(/^@bedrock-core\/ui(?=\/|$)/, '@bedrock-core/ui-runtime');

    return [name, fileURLToPath(import.meta.resolve(target))];
  })),
  aliases: {
    '@minecraft/server': fileURLToPath(new URL('./server.ts', source)),
    '@minecraft/server-ui': fileURLToPath(new URL('./server-ui.ts', source)),
  },
};

export const uiToolkitImports = [
  'import * as compiler from ' + JSON.stringify(fileURLToPath(new URL('../index.ts', source))) + ';',
  'import * as runtime from \'@bedrock-core/ui-runtime/compile\';',
  'import * as ui from \'@bedrock-core/ui-runtime\';',
  'import * as i18n from \'@bedrock-core/i18n\';',
  'import { prepareUi } from ' + JSON.stringify(uiCompileEntry) + ';',
];

export function uiTransforms(root: string, target: 'runtime' | 'build-time'): TransformOptions {
  const analyze = target === 'build-time';

  return {
    filter: { target, id: { include: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx', '**/*.mts', '**/*.cts', '**/*.mjs', '**/*.cjs'],
      exclude: ['**/node_modules/**', '**/*.d.ts'] } },
    cache: analyze ? 'ui-lists-v1' : 'ui-source-lists-v1',
    handler(code, id): string | null {
      if (!id.replaceAll('\\', '/').startsWith(root.replaceAll('\\', '/') + '/')) { return null; }

      if (!/\.[jt]sx$/i.test(id) && !/Text|List/.test(code) && !(analyze && /Image|visible|createContext/.test(code))) { return null; }

      const transformed = transformUi(code, id, root, analyze ? (message): void => console.warn(message) : undefined, analyze);

      return transformed === code ? null : transformed;
    },
  };
}
