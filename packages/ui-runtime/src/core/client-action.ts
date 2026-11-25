import type { AnimationCommand } from '../components/animation';

/** A declarative action executed by the client on a compiled screen. */
export type ClientAction = { readonly type: 'animation'; readonly command: AnimationCommand };
