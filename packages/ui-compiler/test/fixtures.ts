import { symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestContext } from 'node:test';
import { setupProject, run } from '../../../../builder/test-support/project.ts';

const root = fileURLToPath(new URL('../../../../', import.meta.url));

export async function setup(t: TestContext, fixture: 'basic-ui' | 'library-ui') {
  const project = await setupProject(t, fileURLToPath(new URL('./fixtures/' + fixture, import.meta.url)), {
    '@bedrock-core/builder': join(root, 'builder'),
    '@bedrock-core/builder-generator': join(root, 'builder/packages/generator'),
    '@bedrock-core/flexbox': join(root, 'ui/packages/flexbox'),
    '@bedrock-core/i18n': join(root, 'server/packages/i18n'),
    '@bedrock-core/navigation': join(root, 'ui/packages/navigation'),
    '@bedrock-core/ui-compiler': join(root, 'ui/packages/ui-compiler'),
    '@bedrock-core/ui-runtime': join(root, 'ui/packages/ui-runtime'),
    '@minecraft': join(root, 'ui/node_modules/@minecraft'),
    'typescript-native': join(root, 'ui/node_modules/typescript-native'),
  }, ['@bedrock-core/ui-compiler']);

  if (fixture === 'library-ui') {
    await symlink(join(project, 'field-menu'), join(project, 'node_modules/field-menu'),
      process.platform === 'win32' ? 'junction' : 'dir');
  }

  return project;
}

export { run };
