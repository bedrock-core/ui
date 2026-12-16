export * from '@bedrock-core/ui-runtime/test/server';

// App declarations can import command handlers. Only their declarations run at build time.
class RuntimeObject {
  constructor() { throw new Error('Cannot create a Minecraft runtime object while compiling UI'); }
}

export class Block extends RuntimeObject {}
export class BlockComponent extends RuntimeObject {}
export class BlockPermutation extends RuntimeObject {}
export class Dimension extends RuntimeObject {}
export class Entity extends RuntimeObject {}
export class EntityComponent extends RuntimeObject {}
export class World extends RuntimeObject {}
export class LocationInUnloadedChunkError extends Error {}
export const CommandPermissionLevel = {};
export const CustomCommandParamType = {};
export const CustomCommandStatus = {};
export const DimensionTypes = {};
export const PlayerPermissionLevel = {};
