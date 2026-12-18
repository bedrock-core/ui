import { describe, expect, it } from 'vitest';
import { sliderValueBindings } from '../slider-value';

import { evaluate, type Scalar } from '../../../__fixtures__/binding-expression';

function caption(bindings: ReturnType<typeof sliderValueBindings>, stop: number): Scalar | undefined {
  const properties: Record<string, Scalar> = { '#raw': 'x'.repeat(175) + ': ' + stop };

  for (const binding of bindings) {
    if (binding.source_property_name && binding.target_property_name) {
      properties[binding.target_property_name] = evaluate(binding.source_property_name, properties);
    }
  }

  return properties['#shown'];
}

describe('authored slider captions', () => {
  it.each([
    { min: 0, max: 1, step: 0.01, stop: 5, text: '0.05' },
    { min: 0, max: 1, step: 0.01, stop: 52, text: '0.52' },
    { min: 0, max: 1, step: 0.01, stop: 100, text: '1.00' },
    { min: -0.75, max: 1.25, step: 0.25, stop: 1, text: '-0.50' },
    { min: 0.5, max: 2.5, step: 1, stop: 1, text: '1.5' },
    { min: -0.75, max: 1.25, step: 1, stop: 1, text: '0.25' },
    { min: 0.125, max: 1.125, step: 0.5, stop: 1, text: '0.625' },
    { min: 0.05, max: 0.45, step: 0.2, stop: 1, text: '0.25' },
    { min: 0, max: 1e-6, step: 1e-7, stop: 3, text: '0.0000003' },
    { min: 1.2e-7, max: 1.12e-6, step: 1e-7, stop: 1, text: '0.00000022' },
    { min: 0, max: 0.35, step: 0.2, stop: 2, text: '0.35' },
    { min: 0.05, max: 123456.05, step: 0.01, stop: 12345600, text: '123456.05' },
  ])('renders $text from stop $stop in [$min, $max]', ({ stop, text, ...range }) => {
    const bindings = sliderValueBindings(range);

    expect(caption(bindings, stop)).toBe('§r' + text);
    expect(bindings.length).toBeLessThan(100);
  });

  it('uses the final remainder directly for every hundredth of a unit', () => {
    const bindings = sliderValueBindings({ min: 0, max: 1, step: 0.01 });

    expect(bindings.at(-1)?.source_property_name).toContain('#remaining_1');
    expect(bindings.some(binding => binding.target_property_name?.startsWith('#digit_1'))).toBe(false);
    for (let stop = 0; stop <= 100; stop++) {
      expect(caption(bindings, stop)).toBe('§r' + (stop / 100).toFixed(2));
    }
  });

  it('rejects decimal ranges beyond exact integer precision', () => {
    expect(() => sliderValueBindings({ min: 0.01, max: 1e20, step: 0.01 })).toThrow(/exact decimal precision/);
  });
});
