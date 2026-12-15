import { Animation, Button, Container, Disclosure, Form, Image, Panel, Screen, Slider, Tabs, Text, Toggle, useState, type AnimationEasing, type JSX } from '@bedrock-core/ui-runtime';
import { jsx } from '@bedrock-core/ui-runtime/jsx-runtime';
import { describe, expect, it } from 'vitest';
import { DynamicText } from '../__fixtures__/DynamicText';
import { child, eachControl } from '../__fixtures__/helpers';
import { sample, timelineOf } from '../animation/timeline';
import { compileScreen } from '../compile';
import { compileFormScreen } from '../hosts/form/compile';
import type { Control, Document } from '../jsonui';

const sheet = { frameSize: [24, 16], frameCount: 4, fps: 4 } as const;
const spec = { namespace: 'sample', name: 'animation' };
const texture = 'textures/ui/art';
const fade = Animation.timing({ from: 0.15, to: 1, duration: 1 });
const slide = Animation.timing({ from: [0, 0], to: [72, 0], duration: 1 });
const frame = Animation.flipbook(sheet);
const spinner = Animation.clip({ alpha: fade, frame }, { loop: true });
const pulse = Animation.clip({ alpha: Animation.sequence(fade, Animation.timing({ from: 1, to: 0.15, duration: 1 })) }, { loop: true });
const buttonPlay = 'button.sample_animation_animation_clip_0_play';
const buttonReset = 'button.sample_animation_animation_clip_0_reset';

const controls = (document: Document): Control[] => {
  const found: Control[] = [];
  eachControl(document, (_name, control) => { found.push(control); });
  return found;
};

const definition = (document: Document, ref: unknown): Control => {
  if (typeof ref !== 'string' || !ref.startsWith(`@${document.namespace}.`)) { throw new Error(`Invalid animation reference ${String(ref)}`); }
  const entry = document[ref.split('.').at(-1) ?? ''];

  if (entry === undefined || typeof entry === 'string' || 'modifications' in entry) { throw new Error(`Missing animation ${ref}`); }
  return entry;
};

const visuals = (submit?: JSX.Element): JSX.Element => Panel({ width: 156, height: 78, children: [
  Text({ alpha: pulse.alpha, children: 'Fade' }),
  Panel({ offset: slide, position: 'absolute', left: 24, top: 28, width: 12, height: 10, background: 'textures/ui/swatch' }),
  Image({ alpha: spinner.alpha, frame: spinner.frame, width: 40, height: 30, texture }),
  ...submit === undefined ? [] : [submit],
] });

const submit = (): JSX.Element => Form.Button({ type: 'submit', label: 'Done', width: 48, height: 12 });
const hasFlags = (control: Control): boolean => control.disable_anim_fast_forward !== undefined || control.animation_reset_name !== undefined;

describe('animation props', () => {
  it('rejects a baked track whose endpoints depend on script state', () => {
    expect(() => compileFormScreen(() => {
      const [active] = useState(false);
      const alpha = Animation.timing({ from: 0, to: active ? 1 : 0.5, duration: 1 });

      return Screen({ children: Panel({ children: Text({ alpha, children: 'State' }) }) });
    }, spec)).toThrow('changes its animation props or drivers with state');
  });

  it.each([
    ['action', () => compileFormScreen(() => Screen({ children: visuals() }), spec)],
    ['modal', () => compileFormScreen(() => Form({ children: visuals(submit()) }), spec)],
    ['container', () => compileScreen(() => Container({ entity: 'sample:drawer', children: visuals() }), spec)],
  ] as const)('emits alpha, offset and sprite frames on the %s host', (_host, compile) => {
    const { document } = compile();
    const drawn = controls(document);
    const label = drawn.find(control => control.type === 'label' && control.alpha !== undefined);
    const box = drawn.find(control => control.controls?.some(entry => 'motion' in entry));
    const image = drawn.find(control => control.texture === texture);

    expect(label).toMatchObject({ disable_anim_fast_forward: true });
    expect(definition(document, label?.alpha)).toMatchObject({ anim_type: 'alpha', from: 0.15, to: 1, duration: 1 });
    expect(definition(document, definition(document, label?.alpha).next)).toMatchObject({ from: 1, to: 0.15, next: label?.alpha });
    expect(box).toMatchObject({ offset: [24, 28], size: [12, 10] });
    expect(definition(document, child(box ?? {}, 'motion').offset)).toMatchObject({ anim_type: 'offset', from: [0, 0], to: [72, 0] });
    expect(image).toMatchObject({ uv_size: [24, 16], size: [40, 30], keep_ratio: false, bilinear: false });
    expect(definition(document, image?.uv)).toMatchObject({ anim_type: 'flip_book', fps: 4, frame_step: 24, frame_count: 4, next: image?.uv });
    expect(definition(document, image?.alpha)).toMatchObject({ anim_type: 'alpha', duration: 1 });
  });

  it('keeps animation on the native drawable of live fields', () => {
    const label = () => DynamicText({ children: 'Ready', alpha: fade });
    const form = compileFormScreen(() => Screen({ children: Panel({ children: [
      Image({ live: true, texture, width: 20, height: 20, alpha: spinner.alpha, frame: spinner.frame }), label(),
    ] }) }), spec);
    const container = compileScreen(() => Container({ entity: 'sample:drawer', children: label() }), spec);

    expect(controls(form.document)).toContainEqual(expect.objectContaining({
      alpha: expect.stringMatching(/^@/), uv: expect.stringMatching(/^@/), uv_size: [24, 16], collection_index: expect.any(Number),
    }));
    for (const { document } of [form, container]) {
      expect(controls(document).filter(control => control.uv === undefined)).toContainEqual(expect.objectContaining({
        alpha: expect.stringMatching(/^@/), collection_index: expect.any(Number), disable_anim_fast_forward: true,
      }));
    }
  });

  it('chains size and color return stages inside the solved box', () => {
    const grow = Animation.clip({
      size: Animation.timing({ from: [4, 8], to: [18, 8], duration: 0.4, easing: 'out_back', reversible: true }),
      color: Animation.timing({ from: [0, 0, 1], to: [1, 0.5, 0], duration: 0.4, reversible: true }),
    });
    const { document } = compileFormScreen(() => Screen({ children: Panel({ children: Image({
      width: 24, height: 8, texture, size: grow.size, color: grow.color,
    }) }) }), spec);
    const drawn = controls(document);
    const outer = drawn.find(control => control.controls?.some(entry => 'motion' in entry));
    const image = drawn.find(control => control.texture === texture);
    const size = definition(document, child(outer ?? {}, 'motion').size);
    const color = definition(document, image?.color);

    expect(outer?.size).toEqual([24, 8]);
    expect(size).toMatchObject({
      anim_type: 'size', from: [4, 8], to: [18, 8], duration: 0.4, easing: 'out_back',
    });
    expect(definition(document, size.next)).toEqual({
      anim_type: 'size', from: [18, 8], to: [4, 8], duration: 0.4, easing: 'in_back',
    });
    expect(color).toMatchObject({ anim_type: 'color', from: [0, 0, 1], to: [1, 0.5, 0], duration: 0.4 });
    expect(definition(document, color.next)).toEqual({
      anim_type: 'color', from: [1, 0.5, 0], to: [0, 0, 1], duration: 0.4, easing: 'linear',
    });
    expect(size.reversible).toBeUndefined();
    expect(color.reversible).toBeUndefined();
  });

  it('retains parent-relative sizes and signed offsets through native playback and reversal', () => {
    const motion = Animation.clip({
      offset: Animation.timing({ from: [0, '-25%'], to: ['12.5%', 0], duration: 0.4 }),
      size: Animation.timing({ from: ['100%', '100%'], to: [320, 210], duration: 0.4, reversible: true }),
    }, { autoplay: false });
    const { document } = compileFormScreen(() => Screen({ children: Panel({ children: [
      Button({ width: 20, height: 16, onPress: Animation.play(motion) }),
      Panel({ width: '100%', height: 30, size: motion.size, offset: motion.offset, background: texture }),
    ] }) }), spec);
    const drawn = controls(document);
    const target = drawn.find(control => typeof control.offset === 'string' && typeof control.size === 'string');
    const size = definition(document, target?.size);

    expect(size).toMatchObject({ anim_type: 'size', from: ['100%', '100%'], to: [320, 210], play_event: buttonPlay });
    expect(definition(document, size.next)).toMatchObject({ from: [320, 210], to: ['100%', '100%'] });
    expect(definition(document, target?.offset)).toMatchObject({
      anim_type: 'offset', from: [0, '-25%'], to: ['12.5%', 0], play_event: buttonPlay,
    });
  });

  it('preserves mixed pixel and parent-relative units when sampling a slider', () => {
    const motion = Animation.clip({
      size: Animation.timing({ from: ['100%', '100%'], to: [320, 210], duration: 1 }),
      offset: Animation.timing({ from: ['-25%', -8], to: [0, '10%'], duration: 1 }),
    }, { from: Animation.value('position'), range: [0, 2] });
    const { document } = compileFormScreen(() => Form({ children: Panel({ children: [
      Image({ texture, width: 24, height: 16, size: motion.size, offset: motion.offset }),
      jsx(() => Slider({ animationId: 'position', name: 'position', min: 0, max: 2, step: 1, defaultValue: 1 }), {}),
      submit(),
    ] }) }), spec);

    expect(controls(document)).toContainEqual(expect.objectContaining({
      size: ['50% + 160px', '50% + 105px'], offset: ['-12.5%', '5% - 4px'],
    }));
  });

  it('clamps a negative sampled size without clamping the same displacement', () => {
    const { step } = Animation.timing({ from: [0, '0%'], to: ['100%', '50%'], easing: 'in_back', duration: 1 });
    const tracks = timelineOf([{ target: 'box', prop: 'size', step }, { target: 'box', prop: 'offset', step }]);
    const [size, offset] = tracks.tracks.get('box')!;

    expect(sample(size, 0.5)).toEqual([0, 0]);
    expect(sample(offset, 0.5)).toEqual([expect.stringMatching(/^-/), expect.stringMatching(/^-/)]);
  });

  it('rejects invalid layout measures and percentages in texture pixel coordinates', () => {
    const compile = (props: object) => compileFormScreen(() => Screen({ children: Panel({ children:
      Image({ texture, width: 16, height: 16, ...props }),
    }) }), spec);

    expect(() => compile({ size: ['-1%', 1] })).toThrow('invalid size');
    expect(() => compile({ offset: ['25%%', 0] })).toThrow('invalid offset');
    expect(() => compile({ uvSize: ['50%', 10] })).toThrow('positive pixel pair');
    expect(() => compile({ uv: Animation.timing({ from: [0, 0], to: ['50%', 1], duration: 1 }) })).toThrow('invalid timing');
  });

  it('moves an image texture window independently of the layout', () => {
    const pan = Animation.clip({
      uv: Animation.timing({ from: [0, 0], to: [24, 0], duration: 0.5, easing: 'out_cubic', reversible: true }),
    }, { loop: true });
    const { document } = compileFormScreen(() => Screen({ children: Panel({ children: Image({
      width: 12, height: 8, texture, uv: pan.uv, uvSize: [24, 16], alpha: 0.5,
    }) }) }), spec);
    const image = controls(document).find(control => control.texture === texture);
    const start = definition(document, image?.uv);

    expect(image).toMatchObject({ alpha: 0.5, size: [12, 8], uv_size: [24, 16] });
    expect(start).toMatchObject({ anim_type: 'uv', from: [0, 0], to: [24, 0], easing: 'out_cubic' });
    expect(start.reversible).toBeUndefined();
    expect(definition(document, start.next)).toEqual({
      anim_type: 'uv', from: [24, 0], to: [0, 0], duration: 0.5, easing: 'in_cubic', next: image?.uv,
    });
  });

  it('keeps the offset on the panel directly inside a screen', () => {
    const { document } = compileFormScreen(() => Screen({ children: Panel({
      offset: slide, width: 120, height: 60, children: Text({ children: 'Moving' }),
    }) }), spec);

    expect(controls(document)).toContainEqual(expect.objectContaining({ offset: expect.stringMatching(/^@/) }));
  });

  it('emits an image wipe, metadata-driven sprite playback, and spring movement', () => {
    const spring = Animation.timing({ from: [0, 0], to: [12, 0], duration: 1, easing: 'spring', reversible: true });
    const { document } = compileFormScreen(() => Screen({ children: Panel({ children: [
      Image({ texture, width: 28, height: 16, clipRatio: fade, clipDirection: 'right',
        frame: Animation.aseprite({ frameSize: [24, 16] }), offset: spring }),
      Image({ texture: 'textures/ui/once', width: 24, height: 16, clipRatio: 0.25,
        frame: Animation.aseprite({ frameSize: [24, 16], loop: false }) }),
    ] }) }), { ...spec, readTextureMetadata: (path) => {
      expect(path).toBe('textures/ui/once');

      return { frames: [
        { frame: { x: 0, y: 0, w: 24, h: 16 }, duration: 120 },
        { frame: { x: 24, y: 16, w: 24, h: 16 }, duration: 270 },
      ] };
    } });
    const drawn = controls(document);
    const image = drawn.find(control => control.texture === texture);
    const once = drawn.find(control => control.texture === 'textures/ui/once');
    const moving = drawn.find(control => typeof control.offset === 'string');
    const forward = definition(document, moving?.offset);

    expect(image).toMatchObject({ clip_direction: 'right', uv_size: [24, 16] });
    expect(definition(document, image?.clip_ratio)).toMatchObject({ anim_type: 'clip', from: 0.15, to: 1 });
    expect(definition(document, image?.uv)).toEqual({ anim_type: 'aseprite_flip_book', initial_uv: [0, 0], next: image?.uv });
    expect(once).toMatchObject({ clip_ratio: 0.25, clip_direction: 'left' });
    const firstFrame = definition(document, once?.uv);
    const lastFrame = definition(document, firstFrame.next);

    expect(firstFrame).toMatchObject({ anim_type: 'uv', from: [0, 0], to: [0, 0], duration: 0.12 });
    expect(lastFrame).toEqual({ anim_type: 'uv', from: [24, 16], to: [24, 16], duration: 0.27, easing: 'linear' });
    expect(forward).toMatchObject({ anim_type: 'offset', easing: 'spring', from: [0, 0], to: [12, 0] });
    expect(definition(document, forward.next)).toMatchObject({ easing: 'spring', from: [12, 0], to: [0, 0] });
  });

  it.each([
    ['in_cubic', 'out_cubic', 1.25],
    ['in_back', 'out_back', -0.876975],
    ['in_quart', 'out_quart', 0.625],
    ['out_bounce', 'in_bounce', 7.65625],
    ['in_out_sine', 'in_out_sine', 5],
    ['in_out_elastic', 'in_out_elastic', 5],
  ] as const)('supports authored %s for native playback and scrubbing', (easing, reverse, midpoint) => {
    const offset = Animation.timing({ from: [0, 0], to: [10, 0], duration: 1, easing, reversible: true });
    const { document } = compileFormScreen(() => Screen({ children: Panel({ children:
      Image({ texture, width: 16, height: 16, offset }),
    }) }), spec);
    const animation = definition(document, controls(document).find(control => typeof control.offset === 'string')?.offset);
    const track = timelineOf([{ target: 'image', prop: 'offset', step: offset.step }]).tracks.get('image')![0];

    expect(animation.easing).toBe(easing);
    expect(definition(document, animation.next).easing).toBe(reverse);
    expect((sample(track, 0.5) as readonly number[])[0]).toBeCloseTo(midpoint);
  });

  it('rejects unknown easing names from JavaScript inputs during compilation', () => {
    const alpha = Animation.timing({ from: 0, to: 1, duration: 1, easing: 'custom' as AnimationEasing });

    expect(() => compileFormScreen(() => Screen({ children: Panel({ children: Text({
      alpha, children: 'Fade',
    }) }) }), spec)).toThrow('unknown easing "custom"');
  });

  it('clamps authored numeric values to a valid inclusive interval', () => {
    expect(Animation.clamp(-0.2, 0, 1)).toBe(0);
    expect(Animation.clamp(0.4, 0, 1)).toBe(0.4);
    expect(Animation.clamp(1.2, 0, 1)).toBe(1);
    expect(() => Animation.clamp(0.5, 1, 0)).toThrow(RangeError);
    expect(() => Animation.clamp(NaN, 0, 1)).toThrow(RangeError);
  });

  it('rejects invalid flipbooks and competing texture tracks', () => {
    expect(() => compileFormScreen(() => Screen({ children: Panel({ children: Image({
      width: 30, height: 30, texture, frame: Animation.flipbook({ ...sheet, frameCount: 0 }),
    }) }) }), spec)).toThrow('requires positive integer');
    expect(() => compileFormScreen(() => Screen({ children: Panel({ children: Image({
      width: 30, height: 30, texture, frame, uv: [0, 0],
    }) }) }), spec)).toThrow('uv and frame both control');
  });
});

describe('animation playback', () => {
  it('holds the first pose of a delayed track and keeps the clip press driver', () => {
    const clip = Animation.clip({ alpha: fade, offset: slide }, { autoplay: false });
    const { document } = compileFormScreen(() => Screen({ children: Panel({ children: [
      Button({ width: 20, height: 16, onPress: Animation.play(clip) }),
      Image({ texture, width: 16, height: 16, alpha: Animation.delay(0.35, clip.alpha), offset: clip.offset }),
    ] }) }), spec);
    const drawn = controls(document);
    const alpha = definition(document, drawn.find(control => control.texture === texture)?.alpha);
    const offset = definition(document, drawn.find(control => typeof control.offset === 'string')?.offset);

    expect(alpha).toMatchObject({ from: 0.15, to: 0.15, duration: 0.35, play_event: buttonPlay });
    expect(definition(document, alpha.next)).toEqual({ anim_type: 'alpha', from: 0.15, to: 1, duration: 1, easing: 'linear' });
    expect(offset).toMatchObject({ from: [0, 0], to: [72, 0], play_event: buttonPlay });
    const wait = definition(document, offset.next);

    expect(wait.anim_type).toBe('wait');
    expect(wait.duration).toBeCloseTo(0.35);
  });

  it('routes named Button presses into playback without adding server form entries', () => {
    const clip = Animation.clip({ alpha: fade }, {
      on: Animation.press('start'), resetOn: Animation.press('again'),
    });
    const { document, entries } = compileFormScreen(() => Screen({ children: Panel({ children: [
      Button({ width: 30, height: 20, animationId: 'start' }),
      Button({ width: 30, height: 20, animationId: 'again' }),
      Image({ width: 16, height: 16, texture, alpha: clip.alpha }),
    ] }) }), spec);
    const drawn = controls(document);
    const [play, reset] = ['start', 'again'].map(id => `button.sample_animation_animation_press_${id}`);

    expect(entries).toHaveLength(0);
    expect(drawn.filter(control => control.type === 'button').map(control => control.button_mappings)).toEqual(
      [play, reset].map(event => [
        { from_button_id: 'button.menu_select', to_button_id: event, mapping_type: 'pressed' },
        { from_button_id: 'button.menu_ok', to_button_id: event, mapping_type: 'focused' },
      ]),
    );
    const image = drawn.find(control => control.texture === texture);

    expect(definition(document, image?.alpha)).toMatchObject({ play_event: play });
    expect(image).toMatchObject({ animation_reset_name: reset });
  });

  it('adds a tab action and a named disclosure press alongside native toggle input', () => {
    const clip = Animation.clip({ alpha: fade }, { autoplay: false, resetOn: Animation.press('drawer') });
    const { document, entries } = compileFormScreen(() => Screen({ children: Panel({ children: [
      Tabs({ children: [
        Tabs.Tab({ header: Text({ children: 'First' }), children: Text({ children: 'First pane' }) }),
        Tabs.Tab({ onPress: Animation.play(clip), header: Text({ children: 'Second' }), children: Text({ children: 'Second pane' }) }),
      ] }),
      Disclosure({
        width: 96, animationId: 'drawer', defaultOpen: false,
        header: Text({ children: 'Close' }), headerClosed: Text({ children: 'Open' }),
        children: Text({ children: 'Drawer content' }),
      }),
      Image({ width: 16, height: 16, texture, alpha: clip.alpha }),
    ] }) }), spec);
    const drawn = controls(document);
    const toggles = drawn.filter(control => control.type === 'toggle');
    const reset = 'button.sample_animation_animation_press_drawer';

    expect(entries).toHaveLength(0);
    expect(toggles).toHaveLength(3);
    for (const event of [buttonPlay, reset]) {
      const mappings = toggles.find(control => control.button_mappings?.[0]?.to_button_id === event)?.button_mappings;

      expect(mappings?.slice(0, 2)).toEqual([
        { from_button_id: 'button.menu_select', to_button_id: event, mapping_type: 'pressed', consume_event: false },
        { from_button_id: 'button.menu_ok', to_button_id: event, mapping_type: 'focused', consume_event: false },
      ]);
      expect(mappings?.slice(2)).toEqual(expect.arrayContaining([
        expect.objectContaining({ from_button_id: 'button.menu_select', to_button_id: 'button.menu_select' }),
        expect.objectContaining({ from_button_id: 'button.menu_ok', to_button_id: 'button.menu_ok' }),
      ]));
    }
    const image = drawn.find(control => control.texture === texture);

    expect(definition(document, image?.alpha)).toMatchObject({ play_event: buttonPlay });
    expect(image).toMatchObject({ animation_reset_name: reset });
  });

  it.each([
    ['form', (children: JSX.Element) => compileFormScreen(() => Screen({ children }), spec)],
    ['container', (children: JSX.Element) => compileScreen(() => Container({ entity: 'sample:drawer', children }), spec)],
  ] as const)('reads tab selection and disclosure state on a %s', (_host, compile) => {
    const driven = (id: string) => Animation.clip({ alpha: fade }, {
      on: Animation.change(id, true), resetOn: Animation.change(id, false),
    });
    const { document } = compile(Panel({ children: [
      jsx(Tabs, { width: 100, height: 46, children: [
        Tabs.Tab({ header: Text({ children: 'First' }), animationId: 'first-tab' }),
        Tabs.Tab({ header: Text({ children: 'Second' }), animationId: 'second-tab' }),
      ] }),
      Disclosure({ defaultOpen: false, animationId: 'drawer', header: Text({ children: 'Open' }), children: Text({ children: 'Inside' }) }),
      ...['first-tab', 'second-tab', 'drawer'].map(id => Image({ texture, width: 10, height: 10, alpha: driven(id).alpha })),
    ] }));
    const named = new Map<string, Control>();

    eachControl(document, (name, control) => { named.set(name, control); });
    const gates = controls(document).filter(control => control.type === 'collection_panel' && control.factory?.name.includes('_animation_'));

    expect(gates.map(control => control.property_bag?.['#collection_length'])).toEqual([1, 0, 0]);
    expect(gates.map(control => named.get(control.bindings?.[0]?.source_control_name ?? '')?.type)).toEqual(['toggle', 'toggle', 'toggle']);
  });

  it.each([Screen, Form])('plays and resets several props from a local button', (Root) => {
    const reveal = Animation.clip({
      alpha: Animation.sequence(fade, Animation.wait(0.3), Animation.timing({ from: 1, to: 0.15, duration: 1 })),
      offset: slide,
    }, { autoplay: false });
    const result = compileFormScreen(() => Root({ children: Panel({ children: [
      Image({ texture, width: 20, height: 20, alpha: reveal.alpha, offset: reveal.offset }),
      Text({ children: 'Shared alpha', alpha: reveal.alpha }),
      Button({ onPress: Animation.play(reveal) }), Button({ onPress: Animation.reset(reveal) }),
      ...Root === Form ? [submit()] : [],
    ] }) }), spec);
    const drawn = controls(result.document);
    const stages = drawn.filter(control => control.anim_type !== undefined);

    expect(result.entries.filter(entry => entry.role === 'button')).toHaveLength(0);
    expect(drawn.flatMap(control => control.button_mappings ?? [])).toContainEqual(expect.objectContaining({ to_button_id: buttonPlay }));
    expect(stages.filter(stage => stage.play_event === buttonPlay)).toHaveLength(3);
    expect(stages.every(stage => stage.reset_event === buttonReset && stage.resettable)).toBe(true);
    expect(drawn.filter(hasFlags).every(control => [control.alpha, control.offset].some(value => typeof value === 'string'))).toBe(true);
  });

  it('starts a repeating clip from one client press without shifting server press entries', () => {
    const reveal = Animation.clip({ alpha: fade }, { autoplay: false, loop: true });
    const serverPress = Button({ onPress: ({ player }) => player });
    const { document, entries } = compileFormScreen(() => Screen({ children: Panel({ children: [
      Button({ alpha: reveal.alpha, width: 24, height: 20, onPress: Animation.play(reveal) }),
      serverPress,
      Button({ onPress: Animation.reset(reveal) }),
    ] }) }), spec);
    const drawn = controls(document);
    const animated = drawn.find(control => typeof control.alpha === 'string');
    const start = definition(document, animated?.alpha);
    const repeat = definition(document, start.next);

    expect(entries.map(entry => [entry.entry, entry.role])).toEqual([[0, 'button']]);
    expect(animated?.button_mappings).toEqual([
      { from_button_id: 'button.menu_select', to_button_id: buttonPlay, mapping_type: 'pressed' },
      { from_button_id: 'button.menu_ok', to_button_id: buttonPlay, mapping_type: 'focused' },
    ]);
    expect(start).toMatchObject({ play_event: buttonPlay, reset_event: buttonReset });
    expect(repeat.next).toBe(start.next);
    expect(repeat.play_event).toBeUndefined();
  });

  it('sequences a native reversible flipbook after a pause', () => {
    const reverse = Animation.flipbook({ ...sheet, reversible: true });
    const reel = Animation.clip({ frame: Animation.sequence(Animation.wait(0.2), reverse) }, { autoplay: false });
    const { document } = compileFormScreen(() => Screen({ children: Panel({ children: [
      Image({ texture, width: 24, height: 16, frame: reel.frame }),
      Button({ onPress: Animation.play(reel) }), Button({ onPress: Animation.reset(reel) }),
    ] }) }), spec);
    const first = controls(document).find(control => control.anim_type === 'uv');

    expect(first).toMatchObject({ duration: 0.2, from: [0, 0], to: [0, 0], play_event: buttonPlay });
    expect(definition(document, first?.next)).toMatchObject({
      anim_type: 'flip_book', fps: 4, reversible: true, reset_event: buttonReset,
    });
  });

  it('samples static poses on a native stepped slider', () => {
    const preview = Animation.clip({ alpha: fade, offset: slide, frame }, { from: Animation.value('slider'), range: [10, 20] });
    const { document } = compileFormScreen(() => Form({ children: Panel({ children: [
      Image({ texture, width: 24, height: 16, alpha: preview.alpha, offset: preview.offset, frame: preview.frame }),
      jsx(() => Slider({ animationId: 'slider', name: 'level', min: 10, max: 20, step: 5, defaultValue: 15 }), {}),
      submit(),
    ] }) }), spec);
    const drawn = controls(document);
    const poses = drawn.filter(control => control.texture === texture);

    expect(drawn).toContainEqual(expect.objectContaining({
      bindings: [expect.objectContaining({ source_property_name: '(#native = 15)' })], property_bag: { '#visible': true },
    }));
    expect(poses.map(pose => pose.uv)).toEqual([[0, 0], [48, 0], [72, 0]]);
    expect(drawn.filter(hasFlags)).toEqual([]);
  });

  it('starts a fresh clip while a native toggle is checked', () => {
    const reveal = Animation.clip({ alpha: fade }, { on: Animation.change('details', true), resetOn: Animation.change('details', false) });
    const { document } = compileFormScreen(() => Form({ children: Panel({ children: [
      Image({ texture, width: 20, height: 20, alpha: reveal.alpha }),
      jsx(Toggle, { animationId: 'details', name: 'details', defaultValue: true }),
      submit(),
    ] }) }), spec);
    const drawn = controls(document);

    expect(drawn).toContainEqual(expect.objectContaining({ type: 'collection_panel',
      property_bag: { '#collection_length': 1 }, bindings: [expect.objectContaining({ source_property_name: '(#toggle_state * 1)' })],
    }));
    expect(drawn.filter(hasFlags)).toEqual([expect.objectContaining({ texture, alpha: expect.stringMatching(/^@/) })]);
  });
});
