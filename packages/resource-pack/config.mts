import { join } from 'node:path';
import { defineConfig } from '@bedrock-core/builder';

const development = process.env.APPDATA && join(process.env.APPDATA, 'Minecraft Bedrock/Users/Shared/games/com.mojang');

defineConfig({
  profiles: {
    build: {
      packs: {
        resourcePack: {
          input: './packs/RP',
          output: './build/@bedrock-core_ui_rp',
        },
      },
    },
    default: {
      packs: {
        resourcePack: {
          input: './packs/RP',
          output: development
            ? join(development, 'development_resource_packs/@bedrock-core_ui_rp')
            : './build/@bedrock-core_ui_rp',
        },
      },
    },
  },
});
