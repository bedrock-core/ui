import { expect } from 'vitest';

export type Scalar = string | number | boolean;

/** Evaluates arithmetic and string operations used by JSON UI bindings. */
export function evaluate(source: string, properties: Record<string, Scalar>): Scalar {
  expect(source).not.toMatch(/>=|<=|==|!=/);
  const tokens = source.match(/'[^']*'|#[\w]+|\b(?:not|and|or)\b|\d+(?:\.\d+)?(?:e[+-]?\d+)?|[()+*/<>=-]/g) ?? [];
  const precedence: Record<string, number> = { 'or': 0, 'and': 0, '>': 1, '<': 1, '=': 1, '+': 2, '-': 2, '*': 3, '/': 3 };
  let at = 0;

  const apply = (operator: string, left: Scalar, right: Scalar): Scalar => {
    if (operator === 'and') { return Boolean(left && right); }

    if (operator === 'or') { return Boolean(left || right); }

    if (operator === '+') {
      if (typeof left === 'string') {
        if (typeof right === 'number' && !Number.isInteger(right)) { throw new Error('A float cannot be concatenated into JSON UI text.'); }

        return left + String(right);
      }

      if (left === 0 && typeof right === 'boolean') { return right; }

      return Number(left) + Number(right);
    }

    if (operator === '-') { return typeof left === 'string' && typeof right === 'string' ? left.replaceAll(right, '') : Number(left) - Number(right); }

    if (operator === '*') {
      if (typeof left === 'string' && /^%\.\d+s$/.test(left)) { return Buffer.from(String(right)).subarray(0, Number(left.slice(2, -1))).toString('utf8'); }

      return Number(left) * Number(right);
    }

    if (operator === '/') { return Number(left) / Number(right); }

    if (operator === '>') { return Number(left) > Number(right); }

    if (operator === '<') { return Number(left) < Number(right); }

    if (operator === '=') { return left === right; }

    throw new Error('Unsupported operator: ' + operator);
  };

  const atom = (): Scalar => {
    const token = tokens[at++];

    if (token === '(') {
      const start = at;
      const result = expression(0);

      expect(tokens.slice(start, at).some(value => value.startsWith('#')), 'Native binding groups require a source property.').toBe(true);
      expect(tokens[at++]).toBe(')');

      return result;
    }

    if (token === '-') { return -Number(atom()); }

    if (token === 'not') { return !atom(); }

    if (token?.startsWith('\'')) { return token.slice(1, -1); }

    if (token?.startsWith('#')) { return properties[token] ?? 0; }

    return Number(token);
  };

  const expression = (minimum: number): Scalar => {
    let left = atom();

    while ((precedence[tokens[at] ?? ''] ?? -1) >= minimum) {
      const operator = tokens[at++];

      left = apply(operator, left, expression(precedence[operator] + 1));
    }

    return left;
  };

  const result = expression(0);

  expect(at).toBe(tokens.length);

  return typeof result === 'string' && result.startsWith('#') && Object.hasOwn(properties, result) ? properties[result] : result;
}
