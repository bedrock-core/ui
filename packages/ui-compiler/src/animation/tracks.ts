import type { AnimationReference, Control, Document } from '../jsonui';
import { easingOf } from './easing';
import type { Pose } from './targets';
import { flipbookStage } from './flipbook';
import { segmentDuration, type Endpoint, type Track } from './timeline';

export interface Playback {
  readonly play?: string;
  readonly reset?: string;
  readonly loop?: boolean;
}

export function trackPose(document: Document, tracks: readonly Track[], duration: number, name: string, playback: Playback = {}): Pose {
  const pose: Pose = {};

  for (const track of tracks) {
    pose[track.property] = emitTrack(document, track, duration, `${name}_${track.property}`, playback);
    const frameSize = track.segments[0]?.flipbook?.frameSize;

    if (frameSize !== undefined) { pose.uvSize = [...frameSize]; }
  }

  return pose;
}

export function emitTrack(document: Document, track: Track, duration: number, prefix: string, { play, reset, loop }: Playback): AnimationReference {
  const ref = (index: number): AnimationReference => `@${document.namespace}.${prefix}_${index}`;
  const encode = (value: Endpoint): Control['from'] => typeof value === 'number' ? value : [...value];
  const stages: Control[] = [];
  let end = 0;
  let value = track.segments[0].from;

  for (const segment of track.segments) {
    const gap = segment.at - end;

    if (gap > 1e-9) {
      stages.push(stages.length === 0
        ? { anim_type: track.property, from: encode(value), to: encode(value), duration: gap, easing: 'linear' }
        : { anim_type: 'wait', duration: gap });
    }

    if (segment.flipbook === undefined) {
      const from = encode(segment.from);
      const to = encode(segment.to);

      stages.push({ anim_type: track.property, from, to, duration: segment.duration, easing: segment.easing });

      if (segment.reversible === true) {
        stages.push({ anim_type: track.property, from: to, to: from, duration: segment.duration, easing: easingOf(segment.easing)!.reverse });
      }
    } else {
      stages.push(flipbookStage(segment.flipbook));
    }

    end = segment.at + segmentDuration(segment);
    value = segment.reversible === true ? segment.from : segment.to;
  }

  if (duration > end + 1e-9) { stages.push({ anim_type: 'wait', duration: duration - end }); }

  const resetProperties = reset === undefined ? {} : { reset_event: reset, resettable: true };
  const repeat = loop === true ? ref(play === undefined ? 0 : stages.length) : undefined;

  stages.forEach((stage, i) => {
    const next = i + 1 < stages.length ? ref(i + 1) : repeat;

    document[`${prefix}_${i}`] = { ...stage, ...i === 0 && play !== undefined ? { play_event: play } : {},
      ...resetProperties, ...next === undefined ? {} : { next },
    };
  });

  if (loop === true && play !== undefined) {
    // The first pass waits for the event. Subsequent passes enter an ungated copy.
    document[`${prefix}_${stages.length}`] = {
      ...stages[0], ...resetProperties, next: ref(stages.length === 1 ? stages.length : 1),
    };
  }

  return ref(0);
}
