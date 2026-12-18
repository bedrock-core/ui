/**
 * Build-time surface, for tooling rather than for addons.
 *
 * A compiled screen is rendered on a build machine — no player, no world — by
 * the same pipeline a form uses, under the build owner. What a compiler needs
 * from here is the built tree, the allocation, and the contract the emitted
 * JSON UI has to agree with the runtime on. Kept off the main entry so an
 * addon never imports it by accident.
 */

// The native modal fields. A compiled screen lays them out but does not draw
// them: the widget is the engine's, instantiated by vanilla's row factory.
export { collectFormButtons, MODAL_FORM_BUTTON_SLOT_TYPE } from './components/Form';
export { MODAL_DROPDOWN_SLOT_TYPE, MODAL_INLINE_SELECT_SLOT_TYPE, MODAL_INPUT_SLOT_TYPE, MODAL_SLIDER_SLOT_TYPE, MODAL_TOGGLE_SLOT_TYPE } from './core/fields';

export { buildContainerTree, buildScreenOnce, buildScreenTree } from './hosts/chest/build';

// What is live, found by rendering rather than by being told. Build-only: the
// runtime is handed the answer.
export { probeLiveness } from './core/ir/probe';
export type { ClientChoice, ClientState, ClientValueState } from './hooks/useClientState';
export { clientChangeValues } from './hooks/useClientState';
export type { Probe, ShapeChange } from './core/ir/probe';
export type { ValueObservation, ValueOrigin, ValueSource } from './core/ir/valueSources';
export { valueInputs as __valueInputs } from './core/ir/valueInputs';

export { allocate } from './hosts/chest/allocate';
export { CONTAINER_TEXT_LIMIT, TEXT_NAME_PREFIX, TEXT_EMPTY_VALUE, boundedText } from './hosts/chest/text';
export type { Allocation, CellRole, ChannelEntry, SlotEntry } from './hosts/chest/allocate';

// The form host's half of the same seam. Named apart from the chest's rather
// than exported as a namespace, because `hosts/<host>/index.ts` pulls in that
// host's runtime and a build machine has no use for it.
export { allocate as allocateForm, allocateModal, type ModalRow } from './hosts/form/allocate';
// What each entry is shown with: the build bakes it for a screen that never changes.
export { entryValue } from './hosts/form/runtime';
export type { DisplayText } from '@bedrock-core/i18n';
export type { EntryEntry, Placement as FormPlacement } from './hosts/form/allocate';

// The liveness seam the compiled snapshot rides: the build detects a carried
// visible by probing, records the ordinals, and the runtime marks the same
// elements back onto its tree. The fingerprint and the baked strings are what
// `debug` diffs a render against.
export { bakedWalk, lookIndexOf, shapeOf, variantsAt, walkWithOwners } from './core/ir/probe';
export { hasMechanism } from './core/ir/claims';
export type { VariantTable } from './core/ir/probe';
export type { CompiledSnapshot } from './core/render/screens';
export { registerBuildScreenKey } from './core/render/screens';
export {
  COLLECTION as FORM_COLLECTION, COMPILED_HEADER as FORM_COMPILED_HEADER, compiledPrefix, DETAILS_BINDING as FORM_DETAILS_BINDING,
  COUNT_PREFIX as FORM_COUNT_PREFIX, ENCODING_MAX, ENCODING_MIN, FLAG_OFF as FORM_FLAG_OFF,
  FLAG_ON as FORM_FLAG_ON, keyFrom as formKeyFrom, LOOK_PREFIX as FORM_LOOK_PREFIX, titleFor as formTitleFor,
  VOCABULARY_MAX, VOCABULARY_MIN,
} from './hosts/form/contract';
export { analyze, claim, visiblesAt } from './core/ir';
export type { Analysis, CellClaim, ChannelClaim, Claims } from './core/ir';
export {
  BLANK_ICON, BLOCK_SLOT_LIMIT, blockCapacityError, COLLECTION, IDENTITY, LAYOUT_PROPERTY, layoutKey,
  LOOK_LIMIT, MAX_LAYOUT, namespaceOf, protocolItemDefinitions, protocolItemId, SENTINEL_SLOTS, STATE_PROPERTY,
  VIRTUAL_SLOT_LIMIT, virtualCapacityError,
} from './hosts/chest/contract';
export type { ProtocolItemDefinition, ProtocolRole } from './hosts/chest/contract';

// What the compiler reads off a built tree: every component owns the shape of
// its own props, so the readers live beside the components.
export { BACKGROUND_SLOT_TYPE } from './components/Background';
export { BUTTON_TYPE, isExitButton, isNamedClientButton } from './components/Button';
export { actionMetadataOf } from './core/render/actions';
export { compileDataOf } from './core/render/data';
export { SELECTION_PAGE_SLOT_TYPE, selectionMaskLength } from './components/Selection';
export { whyNotPlainData } from './core/plainData';
export { CONTAINER_TYPE, containerHandlers, containerHost, containerRoot } from './components/Container';
export type { ContainerHost } from './components/Container';
export { declaredStatic, SCREEN_TYPE } from './components/Screen';
export { hostFor, rootOf } from './hosts';
export { transitionRoutes, transitionTag, transitionTitle, type TransitionRoutes } from './components/transition';
export { IMAGE_TYPE, liveTexture } from './components/Image';
export { EMBED_SLOT_TYPE, embedMarker, embedPlacementOf, embedSlotIndex, entryBaseOf, isEmbedRoot, isEmbedSlot } from './components/Embed';
export {
  fallbackGroupDefaults, isGroupDefaults, optionElements, optionLabelPosition, readOption,
} from './components/Form/optionPayload';
export type { GroupOptionDefaults, OptionData } from './components/Form/optionPayload';
export type { EmbedPlacement } from './components/Embed';
export { PANEL_TYPE } from './components/Panel';
export { animationEasingFamilies, isAnimationTrack, type AnimationEndpoint, type AnimationStep } from './components/animation';
export { SCROLL_GUTTER, SCROLL_RESERVE, SCROLL_SLOT_TYPE, SCROLL_TRACK_WIDTH, SCROLL_VIEWPORT, WIDE_RECT } from './components/Scroll';
export { SWAP_LOOK_SLOT_TYPE, SWAP_SLOT_TYPE } from './components/Swap';
export type { SwapState } from './components/Swap';
export { FACTORY_LIST_TYPE, LIST_SLOT_TYPE, listCapacity, listCount } from './components/List';
export { factoryList, formLists, indicatorTag } from './hosts/form/lists';
export { isForeignSlot, SLOT_CELL, SLOT_TYPE, slotInteractive, slotRole, slotSource } from './components/Slot';
export type { SlotSource } from './components/Slot';
export { SLOT_GRID_TYPE, slotGridConfig } from './components/SlotGrid';
export type { SlotGridConfig } from './components/SlotGrid';
export { isTextElementType, textLimit, safeLabelText } from './components/Text';
export { childElements, concreteRoots, isElement } from './core/guards';
export { ContainerScreenError, ScreenRootError } from './core/types';
export { CANONICAL_SCREEN } from '@bedrock-core/flexbox';

// What the compiler needs to draw a built element the way the form render pack
// draws it, and to look through the wrappers the build leaves in the tree.
export { UNSTYLED_TEXTURE } from './components/control';
export { labelFontFields } from './components/Form/controlPayload';
export { TEXT_SHADOW_TYPE, TEXT_SHADOW_WRAP_TYPE } from './components/Text';
export { isTransparentType } from './core/componentRegistry';

// Every language the pack ships, registered by the build before it renders a screen, so text
// whose shape depends on what it says is composed for each of them.
export { buildLocales, setBuildLocales } from './core/render/buildPass';
export type { BuildLocales, ComposedRecord } from './core/render/buildPass';
export { EMPTY_PIECE, parseTrans, splitTrans, TransError } from './util/trans';
export type { TransLayout, TransPiece } from './util/trans';

export { hasTextChannel, textChannelsAt, textValues, valueChannelsAt } from './core/ir/text';
