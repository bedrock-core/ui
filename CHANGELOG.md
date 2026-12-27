# @bedrock-core/ui

## 0.17.2

### Patch Changes

- Updated dependencies [[`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0), [`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0), [`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0), [`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0)]:
  - @bedrock-core/ui-compiler@0.5.2
  - @bedrock-core/ui-runtime@0.17.2
  - @bedrock-core/ore-styled@0.14.0
  - @bedrock-core/navigation@0.16.2

## 0.17.1

### Patch Changes

- Updated dependencies [[`7b8f432`](https://github.com/bedrock-core/ui/commit/7b8f432e72c1dacfd51718bde5d3a4b8053b4455)]:
  - @bedrock-core/ui-compiler@0.5.1
  - @bedrock-core/ui-runtime@0.17.1
  - @bedrock-core/navigation@0.16.1
  - @bedrock-core/ore-styled@0.13.0

## 0.17.0

### Minor Changes

- [`e3b08cd`](https://github.com/bedrock-core/ui/commit/e3b08cdbcc0747f65a6e2739dbfe7e065fab5a9e) Thanks [@drav0011](https://github.com/drav0011)! - Compile resource pack screens with `ui()` from `@bedrock-core/ui-compiler`. Declare apps in `scripts/**/*.ui.ts` in a linked behavior pack or `ui/**/*.ui.ts` in the resource pack. Screen contributions can supply a static `definition` to shape their compiled and runtime screens. Import the in-memory compiler from `@bedrock-core/ui-compiler/compiler`. Forms and container screens fill their viewport and validate layout at 320 × 210.
  
  Use `useClientState` for local choices and named slide, fade and resize transitions for client presses and server handoffs. Lists compile known items, repeat an action form template for runtime data or reserve slots with `max`. A runtime list row can show a selection marker with one childless background `Panel` using `liveVisible`. Detect runtime texture dependencies and bind translations to the owning screen.

### Patch Changes

- Updated dependencies [[`e3b08cd`](https://github.com/bedrock-core/ui/commit/e3b08cdbcc0747f65a6e2739dbfe7e065fab5a9e), [`e3b08cd`](https://github.com/bedrock-core/ui/commit/e3b08cdbcc0747f65a6e2739dbfe7e065fab5a9e)]:
  - @bedrock-core/ui-runtime@0.17.0
  - @bedrock-core/ui-compiler@0.5.0
  - @bedrock-core/navigation@0.16.0
  - @bedrock-core/ore-styled@0.13.0

## 0.16.0

### Minor Changes

- [#22](https://github.com/bedrock-core/ui/pull/22) [`3861e83`](https://github.com/bedrock-core/ui/commit/3861e83b86b22e9d31f0eb0acc256e0ee2ed89cc) Thanks [@drav0011](https://github.com/drav0011)! - Add compiled client-side UI animations. Attach tracks for opacity, position, size, color, clipping, UV motion, FPS flipbooks, or Aseprite playback to control props. Group tracks with `Animation.clip()` and compose timing with 32 easings, delays, waits, sequences, and reversible steps. Use `Animation.clamp()` to bound numeric endpoints.
  
  Start and reset playback with client presses or native state changes, replay clips on resident routes, and scrub clips with stepped modal sliders. Buttons, swaps, tab headers, and disclosure headers accept client actions through `onPress`.

- [#22](https://github.com/bedrock-core/ui/pull/22) [`21a5518`](https://github.com/bedrock-core/ui/commit/21a5518505ecd2160288391debca9beb892b101e) Thanks [@drav0011](https://github.com/drav0011)! - Remove the experimental Ore UI host, its compiler assets and its live-field APIs. Serve screens through action forms, modal forms and native containers.
  
  Use named modal fields for Input, Slider and Dropdown values. Preserve Ore Styled components for these supported native hosts.

- [#22](https://github.com/bedrock-core/ui/pull/22) [`21a5518`](https://github.com/bedrock-core/ui/commit/21a5518505ecd2160288391debca9beb892b101e) Thanks [@drav0011](https://github.com/drav0011)! - Support compiled `<Container virtual>` screens through `render()` and navigation using the beta virtual-container API. Allocate up to 54 native slots, keep each screen on its native item collection, and return remaining author items when the container closes.
  
  Wait for native container closure before opening another container or form, preserve navigation history when an open fails, and cancel superseded render requests. Accept the beta `@minecraft/server` versions that expose virtual containers.

### Patch Changes

- Updated dependencies [[`3861e83`](https://github.com/bedrock-core/ui/commit/3861e83b86b22e9d31f0eb0acc256e0ee2ed89cc), [`21a5518`](https://github.com/bedrock-core/ui/commit/21a5518505ecd2160288391debca9beb892b101e), [`21a5518`](https://github.com/bedrock-core/ui/commit/21a5518505ecd2160288391debca9beb892b101e)]:
  - @bedrock-core/ui-runtime@0.16.0
  - @bedrock-core/ui-compiler@0.4.0
  - @bedrock-core/navigation@0.15.0
  - @bedrock-core/ore-styled@0.12.0

## 0.15.0

### Patch Changes

- [`77f33a5`](https://github.com/bedrock-core/ui/commit/77f33a5840a2c4baf271ed35da2f4c3de6c1983a) Thanks [@drav0011](https://github.com/drav0011)! - Require the matching registry releases of i18n, Observable and Server Runtime. Navigation's API build uses the released Builder compiler.
- Updated dependencies [[`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`7915d87`](https://github.com/bedrock-core/ui/commit/7915d875260e5db9b99f0df351e6a872a06a925b), [`094fc8a`](https://github.com/bedrock-core/ui/commit/094fc8ae4752ef96381a9cafc71df3a346ae8742), [`cad3d82`](https://github.com/bedrock-core/ui/commit/cad3d82f902d45f5538c6a85ce6bec92361b3f06), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`3f44a2d`](https://github.com/bedrock-core/ui/commit/3f44a2dffc352ddfa57d251b2652d454c69648e3), [`3f44a2d`](https://github.com/bedrock-core/ui/commit/3f44a2dffc352ddfa57d251b2652d454c69648e3), [`3f44a2d`](https://github.com/bedrock-core/ui/commit/3f44a2dffc352ddfa57d251b2652d454c69648e3), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`e75c3a7`](https://github.com/bedrock-core/ui/commit/e75c3a70f155217191255ed51f61de1ed42f6416), [`7915d87`](https://github.com/bedrock-core/ui/commit/7915d875260e5db9b99f0df351e6a872a06a925b), [`a75da6b`](https://github.com/bedrock-core/ui/commit/a75da6b69ab820340c40c04800b80fa9990e5c60), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`77f33a5`](https://github.com/bedrock-core/ui/commit/77f33a5840a2c4baf271ed35da2f4c3de6c1983a), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4)]:
  - @bedrock-core/ui-runtime@0.15.0
  - @bedrock-core/navigation@0.14.0
  - @bedrock-core/ore-styled@0.11.3
  - @bedrock-core/flexbox@1.0.3
  - @bedrock-core/ui-compiler@0.3.2
