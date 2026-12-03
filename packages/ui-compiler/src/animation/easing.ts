import type { AnimationEasing } from '@bedrock-core/ui-runtime';
import { animationEasingFamilies } from '@bedrock-core/ui-runtime/compile';

type Curve = (progress: number) => number;
type Family = typeof animationEasingFamilies[number];
interface CurveFamily {
  readonly in: Curve;
  readonly inOut?: Curve;
}

function bounceOut(progress: number): number {
  const end = 2.75;

  if (progress < 1 / end) { return 7.5625 * progress ** 2; }

  if (progress < 2 / end) { return 7.5625 * (progress - 1.5 / end) ** 2 + 0.75; }

  if (progress < 2.5 / end) { return 7.5625 * (progress - 2.25 / end) ** 2 + 0.9375; }

  return 7.5625 * (progress - 2.625 / end) ** 2 + 0.984375;
}

const back = (overshoot: number): Curve => t => (overshoot + 1) * t ** 3 - overshoot * t ** 2;
const elastic = (period: number, phase: number): Curve =>
  t => -(2 ** (10 * t - 10)) * Math.sin((10 * t - phase) * 2 * Math.PI / period);
const mirror = (curve: Curve): Curve => t => 1 - curve(1 - t);
const symmetric = (curve: Curve): Curve => t => t < 0.5 ? curve(2 * t) / 2 : 1 - curve(2 * (1 - t)) / 2;
const withEndpoints = (curve: Curve): Curve => t => t === 0 || t === 1 ? t : curve(t);

const overshoot = 1.70158;
const curves: Record<Family, CurveFamily> = {
  quad: { in: t => t ** 2 },
  cubic: { in: t => t ** 3 },
  quart: { in: t => t ** 4 },
  quint: { in: t => t ** 5 },
  sine: { in: t => 1 - Math.cos(t * Math.PI / 2) },
  expo: { in: t => 2 ** (10 * t - 10) },
  circ: { in: t => 1 - Math.sqrt(1 - t ** 2) },
  back: { in: back(overshoot), inOut: symmetric(back(overshoot * 1.525)) },
  elastic: { in: elastic(3, 10.75), inOut: symmetric(elastic(4.5, 11.125)) },
  bounce: { in: mirror(bounceOut) },
};

interface Easing {
  readonly reverse: AnimationEasing;
  readonly sample: Curve;
}

const linear = (progress: number): number => progress;
const easings = new Map<AnimationEasing, Easing>([
  ['linear', { reverse: 'linear', sample: linear }],
  // Spring runs in the client. The compiler only samples its starting pose.
  ['spring', { reverse: 'spring', sample: linear }],
]);

for (const family of animationEasingFamilies) {
  const curve = curves[family];
  const inward = `in_${family}` as const;
  const outward = `out_${family}` as const;
  const both = `in_out_${family}` as const;

  easings.set(inward, { reverse: outward, sample: withEndpoints(curve.in) });
  easings.set(outward, { reverse: inward, sample: withEndpoints(mirror(curve.in)) });
  easings.set(both, { reverse: both, sample: withEndpoints(curve.inOut ?? symmetric(curve.in)) });
}

export const easingOf = (name: AnimationEasing): Easing | undefined => easings.get(name);
