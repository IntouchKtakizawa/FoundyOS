export class CalculatorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CalculatorError';
  }
}

type Operator = '+' | '-' | '*' | '/' | '^' | '%';
type Token =
  | { type: 'number'; value: number }
  | { type: 'operator'; value: Operator }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenize(expression: string): Token[] {
  const normalized = expression
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/–/g, '-');
  const tokens: Token[] = [];
  let index = 0;
  while (index < normalized.length) {
    const char = normalized[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(normalized.slice(index));
      if (!match) throw new CalculatorError(`Invalid number near "${normalized.slice(index)}".`);
      const value = Number(match[0]);
      if (!Number.isFinite(value)) throw new CalculatorError('That number is too large.');
      tokens.push({ type: 'number', value });
      index += match[0].length;
      continue;
    }
    if (char === '+' || char === '-' || char === '*' || char === '/' || char === '^' || char === '%') {
      tokens.push({ type: 'operator', value: char });
      index += 1;
      continue;
    }
    if (char === '(') {
      tokens.push({ type: 'lparen' });
      index += 1;
      continue;
    }
    if (char === ')') {
      tokens.push({ type: 'rparen' });
      index += 1;
      continue;
    }
    throw new CalculatorError(`Unexpected character "${char}".`);
  }
  return tokens;
}

class Parser {
  private position = 0;

  constructor(private readonly tokens: Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.position];
  }

  private consume(): Token {
    const token = this.tokens[this.position];
    if (!token) throw new CalculatorError('Unexpected end of expression.');
    this.position += 1;
    return token;
  }

  private matchOperator(...operators: Operator[]): Operator | null {
    const token = this.peek();
    if (token && token.type === 'operator' && operators.includes(token.value as Operator)) {
      this.position += 1;
      return token.value as Operator;
    }
    return null;
  }

  parse(): number {
    if (this.tokens.length === 0) throw new CalculatorError('Enter a calculation.');
    const value = this.parseExpression();
    if (this.position < this.tokens.length) {
      const next = this.peek();
      throw new CalculatorError(
        next?.type === 'rparen' ? 'Unexpected closing parenthesis.' : 'Unexpected input after expression.',
      );
    }
    if (!Number.isFinite(value)) throw new CalculatorError('Result is out of range.');
    return Object.is(value, -0) ? 0 : value;
  }

  private parseExpression(): number {
    let value = this.parseTerm();
    let operator = this.matchOperator('+', '-');
    while (operator) {
      const right = this.parseTerm();
      value = operator === '+' ? value + right : value - right;
      if (!Number.isFinite(value)) throw new CalculatorError('Result is out of range.');
      operator = this.matchOperator('+', '-');
    }
    return value;
  }

  private parseTerm(): number {
    let value = this.parseUnary();
    let operator = this.matchOperator('*', '/');
    while (operator) {
      const right = this.parseUnary();
      if (operator === '/') {
        if (right === 0) throw new CalculatorError('Cannot divide by zero.');
        value /= right;
      } else {
        value *= right;
      }
      if (!Number.isFinite(value)) throw new CalculatorError('Result is out of range.');
      operator = this.matchOperator('*', '/');
    }
    return value;
  }

  private parseUnary(): number {
    const sign = this.matchOperator('+', '-');
    if (sign) {
      const value = this.parseUnary();
      return sign === '-' ? -value : value;
    }
    return this.parsePower();
  }

  private parsePower(): number {
    const base = this.parsePostfix();
    if (this.matchOperator('^')) {
      const exponent = this.parseUnary();
      const result = base ** exponent;
      if (Number.isNaN(result)) throw new CalculatorError('That power is undefined.');
      if (!Number.isFinite(result)) throw new CalculatorError('Result is out of range.');
      return result;
    }
    return base;
  }

  private parsePostfix(): number {
    let value = this.parsePrimary();
    while (this.matchOperator('%')) {
      value /= 100;
    }
    return value;
  }

  private parsePrimary(): number {
    const token = this.consume();
    if (token.type === 'number') return token.value;
    if (token.type === 'lparen') {
      const value = this.parseExpression();
      const closing = this.peek();
      if (!closing || closing.type !== 'rparen') throw new CalculatorError('Missing closing parenthesis.');
      this.position += 1;
      return value;
    }
    if (token.type === 'rparen') throw new CalculatorError('Unexpected closing parenthesis.');
    throw new CalculatorError(`Unexpected operator "${token.value}".`);
  }
}

/**
 * Evaluate an arithmetic expression safely (no eval / Function).
 * Supports + - * / ^, parentheses, decimals, unary signs and postfix percent.
 */
export function evaluateExpression(expression: string): number {
  const tokens = tokenize(expression);
  const value = new Parser(tokens).parse();
  if (!Number.isFinite(value)) throw new CalculatorError('Result is out of range.');
  return Object.is(value, -0) ? 0 : value;
}

/** Format a calculator result without floating point noise. */
export function formatCalculatorValue(value: number): string {
  if (!Number.isFinite(value)) return 'Error';
  const cleaned = Object.is(value, -0) ? 0 : Number(value.toPrecision(12));
  if (cleaned === 0) return '0';
  const absolute = Math.abs(cleaned);
  if (absolute >= 1e12 || absolute < 1e-9) {
    return cleaned
      .toExponential(6)
      .replace(/\.?0+e/, 'e')
      .replace('e+', 'e');
  }
  return String(cleaned);
}

export interface SafeEvaluation {
  ok: boolean;
  value: number | null;
  display: string;
  error: string | null;
}

/** Non-throwing wrapper used for live previews in the calculator UI. */
export function tryEvaluate(expression: string): SafeEvaluation {
  try {
    const value = evaluateExpression(expression);
    return { ok: true, value, display: formatCalculatorValue(value), error: null };
  } catch (error) {
    return {
      ok: false,
      value: null,
      display: '',
      error: error instanceof Error ? error.message : 'Invalid expression.',
    };
  }
}
