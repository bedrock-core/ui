# @bedrock-core/ui-compiler

## 0.5.2

### Patch Changes

- [`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0) Thanks [@drav0011](https://github.com/drav0011)! - A modal form with transitions takes the first action after it opens.

- [`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0) Thanks [@drav0011](https://github.com/drav0011)! - Show slider values and the selected dropdown option as soon as a modal opens, with the option list closed. Each slider and dropdown takes one more `custom_form` row. Dropdown options resolve translation keys, and `Dropdown`'s `currentColor` takes one color code.

- [`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0) Thanks [@drav0011](https://github.com/drav0011)! - A screen with an exit slide moves only as the client pops it, so a pressed button stays under the pointer. A press arms how its screen leaves (another direction, a resize or nothing), and every other way out uses the exit slide.
- Updated dependencies [[`f8cf193`](https://github.com/bedrock-core/ui/commit/f8cf1931c677d136efaf827b96de21a3abac98a0)]:
  - @bedrock-core/ui-runtime@0.17.2

## 0.5.1

### Patch Changes

- [`7b8f432`](https://github.com/bedrock-core/ui/commit/7b8f432e72c1dacfd51718bde5d3a4b8053b4455) Thanks [@drav0011](https://github.com/drav0011)! - Use Builder's generated Minecraft evaluation environment for screen compilation and retain in-memory container implementations.
- Updated dependencies []:
  - @bedrock-core/ui-runtime@0.17.1

## 0.5.0

### Minor Changes

- [`e3b08cd`](https://github.com/bedrock-core/ui/commit/e3b08cdbcc0747f65a6e2739dbfe7e065fab5a9e) Thanks [@drav0011](https://github.com/drav0011)! - Compile resource pack screens with `ui()` from `@bedrock-core/ui-compiler`. Declare apps in `scripts/**/*.ui.ts` in a linked behavior pack or `ui/**/*.ui.ts` in the resource pack. Screen contributions can supply a static `definition` to shape their compiled and runtime screens. Import the in-memory compiler from `@bedrock-core/ui-compiler/compiler`. Forms and container screens fill their viewport and validate layout at 320 × 210.
  
  Use `useClientState` for local choices and named slide, fade and resize transitions for client presses and server handoffs. Lists compile known items, repeat an action form template for runtime data or reserve slots with `max`. A runtime list row can show a selection marker with one childless background `Panel` using `liveVisible`. Detect runtime texture dependencies and bind translations to the owning screen.

### Patch Changes

- Updated dependencies [[`e3b08cd`](https://github.com/bedrock-core/ui/commit/e3b08cdbcc0747f65a6e2739dbfe7e065fab5a9e)]:
  - @bedrock-core/ui-runtime@0.17.0

## 0.4.0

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

## 0.3.2

### Patch Changes

- [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4) Thanks [@drav0011](https://github.com/drav0011)! - Identify live labels that outgrow their compiled width and suggest reserving space with width or minWidth. Include test identities or initial text in diagnostics while preserving generated UI.

- [`e75c3a7`](https://github.com/bedrock-core/ui/commit/e75c3a70f155217191255ed51f61de1ed42f6416) Thanks [@drav0011](https://github.com/drav0011)! - Forward accepted Ore button actions through native left-button press, release and click events so the target client's input handling can provide press feedback. Keep readiness probes and automatic dismissal click-only.

- [`7915d87`](https://github.com/bedrock-core/ui/commit/7915d875260e5db9b99f0df351e6a872a06a925b) Thanks [@drav0011](https://github.com/drav0011)! - Forward accepted field and local switch interactions through native press feedback, while keeping their existing value and action handling.

- [`a75da6b`](https://github.com/bedrock-core/ui/commit/a75da6b69ab820340c40c04800b80fa9990e5c60) Thanks [@drav0011](https://github.com/drav0011)! - Limit UI packages to their public files, preserving public test mocks. Declare Flexbox directly for the compiler and Vitest as an optional peer for Runtime test mocks.

- [`77f33a5`](https://github.com/bedrock-core/ui/commit/77f33a5840a2c4baf271ed35da2f4c3de6c1983a) Thanks [@drav0011](https://github.com/drav0011)! - Require the matching registry releases of i18n, Observable and Server Runtime. Navigation's API build uses the released Builder compiler.

- [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4) Thanks [@drav0011](https://github.com/drav0011)! - Infer literal, translated and changing button captions through layout wrappers while retaining separate metadata paths for fixed list slots. Keep production UI documents and compiled payloads unchanged.

- [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4) Thanks [@drav0011](https://github.com/drav0011)! - Keep geometry derived only from live text in the compiled layout instead of allocating appearance channels. Preserve authored layout and style variants, and allow static panels beside live text on compiled modal forms.
- Updated dependencies [[`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`7915d87`](https://github.com/bedrock-core/ui/commit/7915d875260e5db9b99f0df351e6a872a06a925b), [`094fc8a`](https://github.com/bedrock-core/ui/commit/094fc8ae4752ef96381a9cafc71df3a346ae8742), [`cad3d82`](https://github.com/bedrock-core/ui/commit/cad3d82f902d45f5538c6a85ce6bec92361b3f06), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a75da6b`](https://github.com/bedrock-core/ui/commit/a75da6b69ab820340c40c04800b80fa9990e5c60), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`77f33a5`](https://github.com/bedrock-core/ui/commit/77f33a5840a2c4baf271ed35da2f4c3de6c1983a), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4), [`a703247`](https://github.com/bedrock-core/ui/commit/a7032473cafb405e31219eeaba9ece7830b6eac4)]:
  - @bedrock-core/ui-runtime@0.15.0
  - @bedrock-core/flexbox@1.0.3

## 0.3.1

### Patch Changes

- [`d548b7b`](https://github.com/bedrock-core/ui/commit/d548b7b157d1d5f26a4d34e66bd28c26ecc359c5) Thanks [@drav0011](https://github.com/drav0011)! - Layer native container contents below empty-slot covers and cursor artwork while preserving slot input priority.

- [`d548b7b`](https://github.com/bedrock-core/ui/commit/d548b7b157d1d5f26a4d34e66bd28c26ecc359c5) Thanks [@drav0011](https://github.com/drav0011)! - Carry source-derived runtime text dependencies through compiled screens while retaining automatic state probes and baked literal captions.
- Updated dependencies [[`d548b7b`](https://github.com/bedrock-core/ui/commit/d548b7b157d1d5f26a4d34e66bd28c26ecc359c5)]:
  - @bedrock-core/ui-runtime@0.14.1

## 0.3.0

### Minor Changes

- 9842a42: Detect state-driven text automatically, carry each live container value in one item name and preserve compiled text alignment, fractional geometry and button hit areas.
- 223550b: Add the experimental Ore UI host with compiled client resources, reactive fields and navigation integration.

### Patch Changes

- 66f146a: Keep empty output-slot covers below cursor-held items while preserving the input guard that blocks insertion.
- Updated dependencies [9842a42]
- Updated dependencies [223550b]
- Updated dependencies [b0c7a7b]
- Updated dependencies [4c15d57]
  - @bedrock-core/ui-runtime@0.14.0

## 0.2.0

### Minor Changes

- [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56) Thanks [@drav0011](https://github.com/drav0011)! - Plan bounded local transitions through `createStaticNavigation`, with contextual links and server actions, visited-page Back, and server boundaries when the configured context budgets are reached. Compile shared selection gates and glyph-sized input overlays without duplicating page content.

- [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56) Thanks [@drav0011](https://github.com/drav0011)! - Register screen host kinds and portable parameter contracts. Preserve destination parameters and confirmed client page/tab context through Back and cross-realm navigation. Add `navigation(core)` for owner discovery and host openers, and `navigateAsync()` for destination acceptance. Reject invalid inputs and retain navigation state when a host rejects a transition.

- [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56) Thanks [@drav0011](https://github.com/drav0011)! - Compile bounded native navigation with shared page bodies, persistent selection owners, localized hitboxes and server-confirmed action context.

- [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56) Thanks [@drav0011](https://github.com/drav0011)! - Provide static stack and top-tab navigators, typed route links and hooks, player-scoped container refs, and an integrated @bedrock-core transport adapter. Share resident page bodies across a bounded native context graph, confirm logical history before server actions, and retain nested state across server checkpoints.
  
  Expose generic expanded-tree composition, library compilation data and render refresh controls. Preserve conditional native inputs, stateful button faces and semantic test targets in compiled navigation layouts.

### Patch Changes

- [`2729517`](https://github.com/bedrock-core/ui/commit/2729517b640114f13401ead1f24fcb08ae489d97) Thanks [@drav0011](https://github.com/drav0011)! - Group always-mounted state controls and data sources into bounded zero-area panels to keep native control traversal worklists small.

- [`aee2bbd`](https://github.com/bedrock-core/ui/commit/aee2bbd1c440b846b65e34afe74a507bc5374929) Thanks [@drav0011](https://github.com/drav0011)! - Bind form button visibility directly to each entry's enabled flag so disabled faces and click surfaces stay in sync.
  
  Keep native selection bindings limited to mounted scroll variants so small navigation menus do not reference omitted controls.

- [`22c6cc6`](https://github.com/bedrock-core/ui/commit/22c6cc668206ed71821181f3f05546cd9d031735) Thanks [@drav0011](https://github.com/drav0011)! - Keep carried stack rows visible to their runtime gates and let their spacing follow the same visibility entry.

- [`36fd254`](https://github.com/bedrock-core/ui/commit/36fd2543142bb98eb983486fec0937eb0b251bb3) Thanks [@drav0011](https://github.com/drav0011)! - Size compiled dropdown scroll content from its authored option count so inactive inline selectors cannot add blank scrolling space to a shorter popup.

- [`d2b14d6`](https://github.com/bedrock-core/ui/commit/d2b14d6d74934ea856460a720146bda7c45274ec) Thanks [@drav0011](https://github.com/drav0011)! - Bind vanilla action-form button data only while its panel is visible, keeping native buttons out of compiled action forms.

- [`d2b14d6`](https://github.com/bedrock-core/ui/commit/d2b14d6d74934ea856460a720146bda7c45274ec) Thanks [@drav0011](https://github.com/drav0011)! - Render dropdown option labels within each native toggle face so text and styling use that face's collection scope.

- [`856e8f5`](https://github.com/bedrock-core/ui/commit/856e8f5ce288e6a5a806c17809085337ac4a2c9f) Thanks [@drav0011](https://github.com/drav0011)! - Index host socket locations and update their positions through control replacements.

- [`5e67a2f`](https://github.com/bedrock-core/ui/commit/5e67a2fa98f7e9fdbf1a4ee360b39d3bd7de2ef3) Thanks [@drav0011](https://github.com/drav0011)! - Select form screens through title and marker dictionaries, construct routers through the native form factory, and initialize collection and view bindings in viewport-sized screen cells.

- [`aee2bbd`](https://github.com/bedrock-core/ui/commit/aee2bbd1c440b846b65e34afe74a507bc5374929) Thanks [@drav0011](https://github.com/drav0011)! - Localize default Form.Button Submit and Close captions with Minecraft translation keys while preserving explicit labels and authored children.

- [`aee2bbd`](https://github.com/bedrock-core/ui/commit/aee2bbd1c440b846b65e34afe74a507bc5374929) Thanks [@drav0011](https://github.com/drav0011)! - Keep live menu text above native button states and constrain compiled labels to their own layout boxes.
  
  Bind compiled sliders to their native modal rows and display fractional values in their authored units.

- [`161e53e`](https://github.com/bedrock-core/ui/commit/161e53e2a444678f242b70374ccfb88efbc4c3e2) Thanks [@drav0011](https://github.com/drav0011)! - Preserve authored geometry, typography, offsets, and state textures for native form fields. Keep slider values above their thumbs and stretch Dropdown popup backgrounds across the full popup. Apply root visibility, collapse hidden stack rows, require valid form buttons, and emit relative native stack sizing only when it preserves solved geometry.

- [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56) Thanks [@drav0011](https://github.com/drav0011)! - Enable native content-drag gestures in scrolling regions and dropdown popups using the client's touch input mode and gesture setting.

- [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56) Thanks [@drav0011](https://github.com/drav0011)! - Compile translated resident navigation links as native toggles sized to their client-rendered captions. Measure ordinary link content in normal flow so automatic heights and styled layouts retain usable bounds.
- Updated dependencies [[`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`36fd254`](https://github.com/bedrock-core/ui/commit/36fd2543142bb98eb983486fec0937eb0b251bb3), [`aee2bbd`](https://github.com/bedrock-core/ui/commit/aee2bbd1c440b846b65e34afe74a507bc5374929), [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`856e8f5`](https://github.com/bedrock-core/ui/commit/856e8f5ce288e6a5a806c17809085337ac4a2c9f), [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`aee2bbd`](https://github.com/bedrock-core/ui/commit/aee2bbd1c440b846b65e34afe74a507bc5374929), [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`a2c336d`](https://github.com/bedrock-core/ui/commit/a2c336d8f344aa29b5ce41c0490ebb1c6337de56), [`161e53e`](https://github.com/bedrock-core/ui/commit/161e53e2a444678f242b70374ccfb88efbc4c3e2)]:
  - @bedrock-core/ui-runtime@0.13.0

## 0.1.2

### Patch Changes

- [`49006bc`](https://github.com/bedrock-core/ui/commit/49006bcefc0b5ab4fc2d09b92f10201af3b33977) Thanks [@drav0011](https://github.com/drav0011)! - Forward the UI runtime's Minecraft API peer dependencies through the compiler package so consumers provide the correct Bedrock runtime context.

## 0.1.1

### Patch Changes

- Updated dependencies [[`e04d422`](https://github.com/bedrock-core/ui/commit/e04d42249e644ff4807f0e77cf32e723b4233096)]:
  - @bedrock-core/ui-runtime@0.12.1

## 0.1.0

### Minor Changes

- [#13](https://github.com/bedrock-core/ui/pull/13) [`3ccb9af`](https://github.com/bedrock-core/ui/commit/3ccb9af73122f9e3569fbc4c538612f36158ba2c) Thanks [@drav0011](https://github.com/drav0011)! - **Breaking.** A container screen's protocol rides custom items, and a press is a drop.
  
  Every item the runtime places — the sentinel, a button's transport, a guard, a bank cell — is a custom item the addon registers under the namespace of the entity or block its screen opens from, named `<namespace>:core_<hash>`. A compiled screen identifies each by its max durability instead of `#item_id_aux`, so nothing depends on vanilla item ids. The sentinel takes one slot and carries the layout key as its current durability; a button's look rides its item's current durability rather than its stack size. The ui-compiler filter writes the items; the render pack ships the blank icon they draw.
  
  Every input a button routes drops its item: nothing of the runtime's reaches a cursor or an inventory, and the press goes to the player the drop event names. Rebuild every addon with the new filter and update the render pack with the library.
  
  Removed: `SlotGrid`'s `hideOwned` prop, which only hid a transport that no longer reaches the player, and the `PROTOCOL_ITEM`, `TRANSPORT_ITEM`, `GUARD_ITEM`, `COUNT_ITEM`, their `_AUX` values, `splitKey`, `joinKey`, `lookStack`, `OWNED_LORE` and `OWNED_PROPERTY` exports. Added: `IDENTITY`, `PROTOCOL_ROLES`, `protocolItemId`, `protocolItemDefinitions`, `namespaceOf` and `BLANK_ICON`.

- [#13](https://github.com/bedrock-core/ui/pull/13) [`166a5d5`](https://github.com/bedrock-core/ui/commit/166a5d50bd6d3485e2daec6d86268741d01600a6) Thanks [@drav0011](https://github.com/drav0011)! - A `<Link params>` opens its target with those params from a static screen and across realms, not only from a screen rendered at runtime.
  
  A static screen's table carries each link's params beside its key: `ReferenceTarget` is `{ to, params?, replace? }`, and a walk that reaches a key the table does not describe — a screen with handlers of its own, or one only its owner's realm can draw — navigates to it with them. A screen the table does describe is shown from values baked with no props, so it takes none.
  
  Params that leave a bundle are plain data: strings, finite numbers, booleans, null, and arrays and plain objects of those. A link whose params hold anything else — a function, a class instance, `undefined`, `NaN` — keeps its screen's component, and a screen declared `<Screen static>` fails the build naming the part that is not data. `whyNotPlainData(value, path)` is that check.
  
  `@bedrock-core/navigation` hands a screen to its owning realm with its params: `CrossRealm.ask` takes them and a `screen` target carries them as `params`. Params that are not plain data stay behind with a warning, and the screen opens without them.

- [#13](https://github.com/bedrock-core/ui/pull/13) [`83a14ae`](https://github.com/bedrock-core/ui/commit/83a14ae1005117f3e999ea7fe064b02f3736bf7a) Thanks [@drav0011](https://github.com/drav0011)! - **Breaking.** Screens are navigated by key, and a screen of links can be shown by an addon that
  has none of its script.
  
  Every compiled screen has a key — `<addon>:<name>`, written by the build beside the title it is
  drawn by — and a press that opens another screen names that key rather than closing over a handler:
  
  ```tsx
  <Link to="shop:home">Shop</Link>
  ```
  
  Because the target is data on the tree, the build can read it. `addonReference(ns)` reduces this
  addon's static screens to what showing them needs — per screen the title, the value each entry
  carries, and the key each press leads to — and a realm that holds that table can show another
  addon's screens from the pack every client already has, following the links as it goes
  (`presentReference`). That is now how a guide is read across addons.
  
  New in `@bedrock-core/ui-runtime`: `Link`, `navigate`, `back`, `openScreen`, `setNavigator`,
  `addonReference`, `screenReference`, `presentReference`, `isAddonReference`, `isScreenReference`,
  `compiledKeyOf`, `screenForKey`, `compiledScreens`, and the `ScreenKeys` interface a build's
  generated module augments so an addon's own keys are typed. `registerCompiledScreen` now takes
  `{ key, title, snapshot }` instead of positional arguments — it is called by generated code, which
  the build rewrites.
  
  Keys autocomplete: the ui-compiler filter writes `packs/data/ui/screens.generated.d.ts` back into the
  project — the way the i18n and guides filters commit their declarations — so the editor offers this
  addon's keys in `navigate()` and `<Link to>` while another addon's key, which this build never saw,
  is still accepted.
  
  `@bedrock-core/navigation` is the key navigator: `navigate('<addon>:<screen>')`, `replace`, `reset`,
  `back(player)`, `canGoBack`, `currentKey`, `historyOf`, `useNavigation()` inside a screen, and
  `provideReferences(lookup)` to say what resolves a key this bundle did not compile. Coming from the
  stack navigator: `push` is `navigate` (it always stacks), `goBack` is `back`, `reset` takes a key
  instead of a route array, and `setParams` is `replace(key, player, { params })` — a compiled screen
  is drawn from the pack each time it is shown, so new params mean showing it again. The stack is a stack of KEYS — a compiled screen's shape
  is frozen, so a stack of components swapped inside one root cannot exist; `createStackNavigator`,
  `NavigationContainer`, `useRoute`, `stackReducer` and their types are gone.
  
  `@bedrock-core/guides`: `createGuide` is removed — a guide is its compiled screens, and a page is a
  screen rather than a state of one. `guideReference`, `presentGuideReference`, `isGuideReference` and
  `GuideReference` go with it: a guide's screens ride the ordinary screen table. `openGuide(ns, player)`
  is a `navigate()`, so it opens this bundle's guide or another addon's the same way. The views take
  link keys (`linkTo`, `homeTo`) instead of open-page callbacks.
  
  `@bedrock-core/ore-styled`: `Button` and `MenuRow` take `to`, and render a link instead of a plain
  button when given one.
  
  `@bedrock-core/config` resolves keys for the whole realm: it installs `provideReferences` over the
  framework's own table and every addon's published one, publishes this addon's screens with
  `core.register({ screens })`, and opens a guide by navigating to its index key.

- [#13](https://github.com/bedrock-core/ui/pull/13) [`acaca00`](https://github.com/bedrock-core/ui/commit/acaca00dabac57daeefec9980930b71b088f02e8) Thanks [@drav0011](https://github.com/drav0011)! - These three packages are one surface, and they move together.
  
  `@bedrock-core/ui-runtime` is the API an addon writes against, `@bedrock-core/ui-compiler` is what
  turns that into the JSON UI in its pack, and `@bedrock-core/ore-styled` is the control set both
  agree on. A screen is drawn from the pack, so the three are one surface in practice: a component
  the runtime accepts is only real if the compiler can emit it, and a control only exists at all
  because both halves name it the same way. Versioning them apart said otherwise.
  
  `@bedrock-core/ore-styled` is one control per kind, whatever screen draws it. `Button`, `Checkbox`,
  `Radio`, `Toggle`, `Input`, `Dropdown`, `Slider`, `ToggleButtons`, `Tabs`, `Card`, `Divider`, `Header`,
  `MenuRow`, `Trail` and `Form` are the set, and a control renders the same whether it was reached
  from a form, a compiled section or a container screen. `ToggleButtons` makes one choice, or any
  number with `multiple`, and looks the same either way: a chosen segment wears the pressed face, a
  white label and a one-pixel drop on every host. `Tabs` takes a label per `Tabs.Tab` and draws its
  headers on the theme's `tabs` faces, which started as copies of the toggle buttons'. A `MenuRow`
  with `titleMaxLength` or `subtitleMaxLength` draws its lines above its press, so a live row
  compiles.
  
  `@bedrock-core/ui-compiler` publishes the compiler surface an addon's build calls: `toIr` and the
  IR node types, `emit` and the JSON UI document types, `compileScreen` and `buildRouter` for the
  chest host, `compileFormScreen` for the form host, and `faceOf` and the face documents.

- [#13](https://github.com/bedrock-core/ui/pull/13) [`af3a9a7`](https://github.com/bedrock-core/ui/commit/af3a9a78d7088cb8e5e460351a8aab9a0a4f14a1) Thanks [@drav0011](https://github.com/drav0011)! - The build now catches text that a container screen would silently freeze.
  
  A compiled screen's text is written into JSON UI at build time, so a `<Text>` whose content comes from state showed the build's string forever and said nothing about it — a screen that looks right in every screenshot and is wrong the moment anything happens. `maxLength` is what reserves the container slots a changing string needs, and forgetting it had no symptom.
  
  The compiler now renders a screen once for the reference, then again with each `useState` / `useReducer` slot perturbed, and fails the build on what moved:
  
  ```
  "furnace" has 1 <Text> that changes with state but is baked into the layout.
    Baked text is written into JSON UI at build time and never changes again, so the
    screen would show the build's string forever. Give each one `maxLength`, which
    reserves a container slot per character:
      "smelted 0" became "smelted 1" — needs maxLength={9} or more
  ```
  
  The same pass rejects a state change that adds, drops or reorders a cell — a compiled screen is numbered once, so its shape cannot move between renders.
  
  Two things are deliberately not reported: text that already declares `maxLength` (it reserved its cells), and a `<Button>`'s children, which are its face and are baked by definition — an ore-styled button colours its caption by `enabled`, and on a compiled screen only the background swaps.
  
  Probing is not proof: a value that changes only past a threshold no probe crosses is still missed, so `maxLength` remains an explicit marker rather than a hint. Nothing it reports is a false alarm, though — every finding really did change between two renders of the same screen.

- [#13](https://github.com/bedrock-core/ui/pull/13) [`37e3b14`](https://github.com/bedrock-core/ui/commit/37e3b14a57a343db4d50a27972691b39d225eb08) Thanks [@drav0011](https://github.com/drav0011)! - A screen that cannot change ships as a table, not as a component.
  
  A screen is STATIC when every string it shows is baked and every press it takes is a `<Link>`.
  Nothing about it can differ between one present and the next, so the build already knows the
  whole of what showing it requires — the title, the value each entry carries, and where each press
  leads — and the addon ships that instead of the code that would recompute it.
  
  A guide was what this cost the most. Its pages were data in the pack, its views were code in the
  bundle, and every open rebuilt the page's whole block tree to reproduce a layout that had been
  baked into the resource pack at build time. Now a guide page is a row: `GuideBlockList`,
  `GuidePageView`, `GuideHomeView` and the guide manifest are all absent from a built addon, and
  opening a page is one form call.
  
  `<Screen static>` asserts it. The build proves the screen really is static and fails with what
  stopped it otherwise — a live value, or a press it cannot describe — so a screen that was meant to
  cost nothing cannot quietly start costing something. Screens that qualify are detected either way;
  the marker is for the ones where it matters.
  
  New in `@bedrock-core/ui-runtime`: `registerStaticScreens`, and `navigate()` showing a static
  screen straight from its table. `addonReference(ns)` returns what the
  build baked rather than walking components at startup, and `screenReference()` is gone with the
  walk. In `@bedrock-core/ui-compiler`, a compiled screen carries `table`
  when it is one.

- [#13](https://github.com/bedrock-core/ui/pull/13) [`166a5d5`](https://github.com/bedrock-core/ui/commit/166a5d50bd6d3485e2daec6d86268741d01600a6) Thanks [@drav0011](https://github.com/drav0011)! - Text whose shape depends on what it says can be composed by the build in every language the pack ships.
  
  - `<Trans>` draws a translated text whose tags are components, as react-i18next's does: `i18nKey` (or `translations` by locale) and `components` by tag name or index. A `<Text>` component styles its tag's content, and any other component is a press hugging it; `<br/>`, `<strong>` and `<i>` are built in. The build breaks the text into the same number of lines in every language, and each component lands exactly where its text is drawn. A screen whose presses run handlers carries the layout in its snapshot, so a render at runtime emits the same entries.
  - `useComposed` composes a string per language at the width the layout gives a box.
  - `<Button hug>` sizes a press to the text inside it.
  - A baked breadcrumb trail (`Trail segments`, `Header title` and `breadcrumbs`) is one label per language, collapsed the way a live trail is.

### Patch Changes

- Updated dependencies [[`3ccb9af`](https://github.com/bedrock-core/ui/commit/3ccb9af73122f9e3569fbc4c538612f36158ba2c), [`83a14ae`](https://github.com/bedrock-core/ui/commit/83a14ae1005117f3e999ea7fe064b02f3736bf7a), [`b4fc5f2`](https://github.com/bedrock-core/ui/commit/b4fc5f26fd2249a7a425d5488a50a6644006e621), [`4ba50cc`](https://github.com/bedrock-core/ui/commit/4ba50cc651643037f0b3ba5d2207ff8e5b7f51d2), [`440714e`](https://github.com/bedrock-core/ui/commit/440714e5ef61af2b6da28d613d5d9ae385bf60d4), [`166a5d5`](https://github.com/bedrock-core/ui/commit/166a5d50bd6d3485e2daec6d86268741d01600a6), [`83a14ae`](https://github.com/bedrock-core/ui/commit/83a14ae1005117f3e999ea7fe064b02f3736bf7a), [`af3a9a7`](https://github.com/bedrock-core/ui/commit/af3a9a78d7088cb8e5e460351a8aab9a0a4f14a1), [`b4fc5f2`](https://github.com/bedrock-core/ui/commit/b4fc5f26fd2249a7a425d5488a50a6644006e621), [`83a14ae`](https://github.com/bedrock-core/ui/commit/83a14ae1005117f3e999ea7fe064b02f3736bf7a), [`37e3b14`](https://github.com/bedrock-core/ui/commit/37e3b14a57a343db4d50a27972691b39d225eb08), [`166a5d5`](https://github.com/bedrock-core/ui/commit/166a5d50bd6d3485e2daec6d86268741d01600a6)]:
  - @bedrock-core/ui-runtime@0.12.0
