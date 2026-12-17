import { defineConfig } from '@bedrock-core/builder';
import { i18n } from '@bedrock-core/i18n/builder';
import { ui } from '@bedrock-core/ui-compiler';

defineConfig({
  profiles: {
    default: {
      packs: {
        gameplay: { input: 'packs/gameplay', output: 'dist/gameplay' },
        resources: { input: 'packs/resources', output: 'dist/resources', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [i18n(), ui()],
    },
  },
});
