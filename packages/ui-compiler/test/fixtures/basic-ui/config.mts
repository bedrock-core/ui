import { defineConfig } from '@bedrock-core/builder';
import { ui } from '@bedrock-core/ui-compiler';

defineConfig({
  profiles: {
    default: {
      packs: {
        gameplay: { input: 'packs/gameplay', output: 'dist/gameplay' },
        resources: { input: 'packs/resources', output: 'dist/resources', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [ui()],
    },
  },
});
