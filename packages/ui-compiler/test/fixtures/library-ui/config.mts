import { defineConfig } from '@bedrock-core/builder';
import { i18n } from '@bedrock-core/i18n/builder';
import { ui } from '@bedrock-core/ui-compiler';

defineConfig({
  profiles: {
    default: {
      packs: {
        shop: { input: 'packs/shop/BP', output: 'dist/shop' },
        shop_ui: { input: 'packs/shop/RP', output: 'dist/shop_ui', scripts: { tsconfig: 'tsconfig.json' } },
        lodge: { input: 'packs/lodge/BP', output: 'dist/lodge' },
        lodge_ui: { input: 'packs/lodge/RP', output: 'dist/lodge_ui', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [i18n(), ui()],
    },
  },
});
