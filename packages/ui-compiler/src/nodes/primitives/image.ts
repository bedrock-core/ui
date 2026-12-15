import { IMAGE_TYPE, liveTexture } from '@bedrock-core/ui-runtime/compile';
import { imageFace } from '../../faces';
import type { ClientReaders } from '../../client-values';
import { boxOf, tailOf } from '../utils/shared';
import type { NodeBase, NodeDefinition } from '../utils/types';

export interface ImageNode extends NodeBase {
  collection?: true;
  kind: 'image';
  clientValues?: ClientReaders;
  /** The baked path, or the one the build rendered with when the texture is carried. */
  texture: string;
  /**
   * Where the host put the path when the image carries it live. The look is
   * the same either way; only a host with a string channel can draw it, and
   * that host's emit takes over when this is set.
   */
  address?: number;
}

declare module '../utils/types' {
  interface IrNodeMap {
    image: ImageNode;
  }
}

export const imageDefinition: NodeDefinition<ImageNode> = {
  kind: 'image',
  types: [IMAGE_TYPE],

  lower(element, _type, ctx): ImageNode {
    return {
      kind: 'image',
      name: ctx.name('image'),
      rect: ctx.rect,
      ...ctx.decoration,
      texture: tailOf(element.props.value) ?? '',
      ...element.props.__collectionField
        ? { collection: true as const }
        : liveTexture(element) ? { address: ctx.channelOf(element).address } : {},
    };
  },

  socket: node => (node.address === undefined ? undefined : 'texture'),

  // The texture the build rendered with; a host with a string carrier stands
  // its live image here.
  face(node) {
    return imageFace({ ...boxOf(node), texture: node.texture });
  },
};
