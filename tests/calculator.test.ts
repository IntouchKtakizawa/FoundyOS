import { describe, expect, it } from 'vitest';
import {
  CalculatorError,
  evaluateExpression,
  formatCalculatorValue,
  tryEvaluate,
} from '../src/lib/calculator';

describe('evaluateExpression', () => {
  it('respects operator precedence and parentheses', () => {
    expect(evaluateExpression('1 + 2 * 3')).toBe(7);
    expect(evaluateExpression('(1 + 2) * 3')).toBe(9);
    expect(evaluateExpression('1 + 2 * 3 ^ 2')).toBe(19);
    expect(evaluateExpression('((2 + 3) * (4 - 1)) / 5')).toBe(3);
    expect(evaluateExpression('2 * (3 + 4) - 5')).toBe(9);
  });

  it('evaluates left-associatively for + - * /', () => {
    expect(evaluateExpression('10 - 3 - 2')).toBe(5);
    expect(evaluateExpression('100 / 5 / 2')).toBe(10);
    expect(evaluateExpression('20 / 4 * 2')).toBe(10);
  });

  it('evaluates powers right-associatively', () => {
    expect(evaluateExpression('2 ^ 3 ^ 2')).toBe(512);
    expect(evaluateExpression('2 ^ 10')).toBe(1024);
    expect(evaluateExpression('2 ^ -1')).toBe(0.5);
    expect(evaluateExpression('(2 ^ 3) ^ 2')).toBe(64);
  });

  it('supports unary signs', () => {
    expect(evaluateExpression('-3 + 5')).toBe(2);
    expect(evaluateExpression('2 * -3')).toBe(-6);
    expect(evaluateExpression('--5')).toBe(5);
    expect(evaluateExpression('-(2 + 3)')).toBe(-5);
    expect(evaluateExpression('10 - -5')).toBe(15);
    expect(evaluateExpression('+7')).toBe(7);
  });

  it('supports postfix percent', () => {
    expect(evaluateExpression('50%')).toBe(0.5);
    expect(evaluateExpression('200 * 10%')).toBe(20);
    expect(evaluateExpression('(50 + 50)%')).toBe(1);
    expect(evaluateExpression('100 - 25%')).toBe(99.75);
  });

  it('handles decimals, scientific notation and whitespace', () => {
    expect(evaluateExpression('0.1 + 0.2')).toBeCloseTo(0.3, 12);
    expect(evaluateExpression('.5 + .25')).toBe(0.75);
    expect(evaluateExpression('1.5 * 2')).toBe(3);
    expect(evaluateExpression('1e3 + 1')).toBe(1001);
    expect(evaluateExpression('2.5e-1 * 4')).toBe(1);
    expect(evaluateExpression('  6 * 7  ')).toBe(42);
  });

  it('accepts the typographic operators shown on the keypad', () => {
    expect(evaluateExpression('5 × 4 ÷ 2 − 1')).toBe(9);
    expect(evaluateExpression('6 × (2 + 3)')).toBe(30);
  });

  it('normalizes negative zero', () => {
    expect(Object.is(evaluateExpression('-0'), 0)).toBe(true);
    expect(Object.is(evaluateExpression('0 * -1'), 0)).toBe(true);
  });

  it('throws a CalculatorError for division by zero', () => {
    expect(() => evaluateExpression('1 / 0')).toThrow(CalculatorError);
    expect(() => evaluateExpression('1 / 0')).toThrow('Cannot divide by zero.');
    expect(() => evaluateExpression('5 / (3 - 3)')).toThrow('Cannot divide by zero.');
    expect(() => evaluateExpression('0 / 0')).toThrow('Cannot divide by zero.');
  });

  it('throws clear errors for empty or malformed input', () => {
    expect(() => evaluateExpression('')).toThrow('Enter a calculation.');
    expect(() => evaluateExpression('   ')).toThrow('Enter a calculation.');
    expect(() => evaluateExpression('1 + (2')).toThrow('Missing closing parenthesis.');
    expect(() => evaluateExpression('1 + 2)')).toThrow('Unexpected closing parenthesis.');
    expect(() => evaluateExpression(')')).toThrow('Unexpected closing parenthesis.');
    expect(() => evaluateExpression('1 +')).toThrow('Unexpected end of expression.');
    expect(() => evaluateExpression('1 2')).toThrow('Unexpected input after expression.');
    expect(() => evaluateExpression('*')).toThrow('Unexpected operator "*".');
    expect(() => evaluateExpression('1 + * 2')).toThrow('Unexpected operator "*".');
    expect(() => evaluateExpression('2 $ 3')).toThrow('Unexpected character "$".');
    expect(() => evaluateExpression('1..2')).toThrow(CalculatorError);
    expect(() => evaluateExpression('abc')).toThrow(CalculatorError);
  });

  it('rejects undefined or out-of-range results', () => {
    expect(() => evaluateExpression('(-1) ^ 0.5')).toThrow('That power is undefined.');
    expect(() => evaluateExpression('10 ^ 400')).toThrow('Result is out of range.');
    expect(() => evaluateExpression('1e308 * 10')).toThrow('Result is out of range.');
    expect(() => evaluateExpression('1e309')).toThrow('That number is too large.');
  });
});

describe('formatCalculatorValue', () => {
  it('removes floating point noise', () => {
    expect(formatCalculatorValue(0.1 + 0.2)).toBe('0.3');
    expect(formatCalculatorValue(1 / 3)).toBe('0.333333333333');
    expect(formatCalculatorValue(6 * 7)).toBe('42');
    expect(formatCalculatorValue(2.5)).toBe('2.5');
  });

  it('normalizes zero and negative zero', () => {
    expect(formatCalculatorValue(0)).toBe('0');
    expect(formatCalculatorValue(-0)).toBe('0');
  });

  it('uses scientific notation for very large or very small values', () => {
    expect(formatCalculatorValue(1e12)).toBe('1e12');
    expect(formatCalculatorValue(2.5e-10)).toBe('2.5e-10');
    expect(formatCalculatorValue(1e-14)).toBe('1e-14');
    expect(formatCalculatorValue(-3e15)).toBe('-3e15');
    expect(formatCalculatorValue(123456789012)).toBe('123456789012');
  });

  it('returns Error for non-finite values', () => {
    expect(formatCalculatorValue(Number.NaN)).toBe('Error');
    expect(formatCalculatorValue(Number.POSITIVE_INFINITY)).toBe('Error');
    expect(formatCalculatorValue(Number.NEGATIVE_INFINITY)).toBe('Error');
  });
});

describe('tryEvaluate', () => {
  it('returns formatted results for valid expressions', () => {
    expect(tryEvaluate('6 * 7')).toEqual({ ok: true, value: 42, display: '42', error: null });
    expect(tryEvaluate('0.1 + 0.2')).toEqual({ ok: true, value: 0.1 + 0.2, display: '0.3', error: null });
  });

  it('captures errors instead of throwing', () => {
    expect(tryEvaluate('1 / 0')).toEqual({
      ok: false,
      value: null,
      display: '',
      error: 'Cannot divide by zero.',
    });
    expect(tryEvaluate('2 +')).toMatchObject({ ok: false, value: null, display: '', error: 'Unexpected end of expression.' });
    expect(tryEvaluate('')).toMatchObject({ ok: false, error: 'Enter a calculation.' });
  });
});
