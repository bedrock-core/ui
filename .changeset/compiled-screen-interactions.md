---
"@bedrock-core/ui": minor
"@bedrock-core/ui-runtime": minor
"@bedrock-core/ui-compiler": minor
---

Compile resource pack screens with `ui()` from `@bedrock-core/ui-compiler`. Declare apps in `scripts/**/*.ui.ts` in a linked behavior pack or `ui/**/*.ui.ts` in the resource pack. Screen contributions can supply a static `definition` to shape their compiled and runtime screens. Import the in-memory compiler from `@bedrock-core/ui-compiler/compiler`. Forms and container screens fill their viewport and validate layout at 320 × 210.

Use `useClientState` for local choices and named slide, fade and resize transitions for client presses and server handoffs. Lists compile known items, repeat an action form template for runtime data or reserve slots with `max`. A runtime list row can show a selection marker with one childless background `Panel` using `liveVisible`. Detect runtime texture dependencies and bind translations to the owning screen.
