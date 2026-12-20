import { Delete } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { formatCalculatorValue, tryEvaluate } from '../lib/calculator';

type RawOperator = '+' | '-' | '*' | '/' | '^';
type KeyKind = 'digit' | 'function' | 'operator' | 'equals';

interface KeySpec {
  id: string;
  label: string;
  kind: KeyKind;
  ariaLabel?: string;
  wide?: boolean;
  icon?: 'backspace';
}

const OPERATOR_LABELS: Record<RawOperator, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
  '^': '^',
};

const KEY_ROWS: KeySpec[][] = [
  [
    { id: 'clear', label: 'AC', kind: 'function', ariaLabel: 'Clear' },
    { id: 'lparen', label: '(', kind: 'function', ariaLabel: 'Open parenthesis' },
    { id: 'rparen', label: ')', kind: 'function', ariaLabel: 'Close parenthesis' },
    { id: 'backspace', label: '⌫', kind: 'function', ariaLabel: 'Backspace', icon: 'backspace' },
  ],
  [
    { id: '7', label: '7', kind: 'digit' },
    { id: '8', label: '8', kind: 'digit' },
    { id: '9', label: '9', kind: 'digit' },
    { id: 'divide', label: '÷', kind: 'operator', ariaLabel: 'Divide' },
  ],
  [
    { id: '4', label: '4', kind: 'digit' },
    { id: '5', label: '5', kind: 'digit' },
    { id: '6', label: '6', kind: 'digit' },
    { id: 'multiply', label: '×', kind: 'operator', ariaLabel: 'Multiply' },
  ],
  [
    { id: '1', label: '1', kind: 'digit' },
    { id: '2', label: '2', kind: 'digit' },
    { id: '3', label: '3', kind: 'digit' },
    { id: 'subtract', label: '−', kind: 'operator', ariaLabel: 'Subtract' },
  ],
  [
    { id: 'percent', label: '%', kind: 'function', ariaLabel: 'Percent' },
    { id: '0', label: '0', kind: 'digit' },
    { id: 'decimal', label: '.', kind: 'digit', ariaLabel: 'Decimal point' },
    { id: 'add', label: '+', kind: 'operator', ariaLabel: 'Add' },
  ],
  [
    { id: 'power', label: '^', kind: 'function', ariaLabel: 'Power' },
    { id: 'negate', label: '±', kind: 'function', ariaLabel: 'Toggle sign' },
    { id: 'equals', label: '=', kind: 'equals', wide: true, ariaLabel: 'Equals' },
  ],
];

const RAW_OPERATORS = new Set(['+', '-', '*', '/', '^']);
const ALL_OPERATORS = new Set(['+', '-', '*', '/', '^']);

function isRawOperator(char: string): char is RawOperator {
  return RAW_OPERATORS.has(char);
}

function prettyExpression(expression: string): string {
  return expression
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/-/g, '−');
}

function matchingOpenParens(expression: string): number {
  let balance = 0;
  for (const char of expression) {
    if (char === '(') balance += 1;
    if (char === ')') balance -= 1;
  }
  return balance;
}

function toggleTrailingSign(expression: string): string {
  const match = /(?:\d+(?:\.\d*)?|\.\d+)$/.exec(expression);
  if (!match) return expression;
  const start = expression.length - match[0].length;
  const before = expression[start - 1];
  if (before === '-') {
    const beforeMinus = expression[start - 2];
    if (start - 1 === 0 || (beforeMinus !== undefined && (ALL_OPERATORS.has(beforeMinus) || beforeMinus === '('))) {
      return expression.slice(0, start - 1) + expression.slice(start);
    }
  }
  return expression.slice(0, start) + '-' + expression.slice(start);
}

export function Calculator() {
  const [expression, setExpression] = useState('');
  const [committed, setCommitted] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rootRef.current?.focus();
  }, []);

  const preview = useMemo(() => {
    if (!expression || committed !== null || error) return null;
    return tryEvaluate(expression);
  }, [expression, committed, error]);

  const mainDisplay = error ? 'Error' : committed ?? (preview?.ok ? preview.display : expression ? '' : '0');
  const hint = error
    ? error
    : committed !== null
      ? 'Press AC or start typing a new calculation'
      : !expression
        ? 'Use the keypad or your keyboard'
        : preview?.ok
          ? 'Live result'
          : 'Keep typing…';

  const resetAll = () => {
    setExpression('');
    setCommitted(null);
    setError(null);
  };

  const startFresh = (value: string) => {
    setExpression(value);
    setCommitted(null);
    setError(null);
  };

  const inputDigit = (digit: string) => {
    if (error || committed !== null) {
      startFresh(digit === '.' ? '0.' : digit);
      return;
    }
    setExpression((previous) => {
      if (digit === '.') {
        const lastNumber = /(?:\d*\.?\d*)$/.exec(previous)?.[0] ?? '';
        if (lastNumber.includes('.')) return previous;
        if (!lastNumber) return `${previous}0.`;
        return previous + '.';
      }
      const lastChar = previous[previous.length - 1];
      if (lastChar === ')' || lastChar === '%') return `${previous}×${digit}`;
      // Avoid leading zeroes like 007 while preserving "0.".
      const trailingNumber = /(?:^|[^\d.])(0+)$/.exec(previous);
      if (trailingNumber && digit !== '0') {
        return previous.slice(0, previous.length - trailingNumber[1].length) + digit;
      }
      if (previous === '0' && digit !== '0') return digit;
      return previous + digit;
    });
  };

  const inputOperator = (rawOperator: string) => {
    if (!isRawOperator(rawOperator)) return;
    const operator = rawOperator;
    if (error) {
      if (operator === '-') startFresh('-');
      else resetAll();
      return;
    }
    let base = expression;
    if (committed !== null) {
      base = committed;
      setCommitted(null);
    }
    const last = base[base.length - 1];
    if (!base) {
      if (operator === '-') setExpression('-');
      return;
    }
    if (last === '(') {
      if (operator === '-') setExpression(base + '-');
      return;
    }
    if (last === '.') {
      base = `${base.slice(0, -1)}0`;
    }
    if (isRawOperator(last)) {
      if (operator === '-' && (last === '^' || last === '*' || last === '/')) {
        setExpression(base + '-');
      } else {
        setExpression(base.slice(0, -1) + operator);
      }
      return;
    }
    if (last === '%' || last === ')') {
      setExpression(base + operator);
      return;
    }
    setExpression(base + operator);
  };

  const inputOpenParen = () => {
    if (error || committed !== null) {
      startFresh('(');
      return;
    }
    const last = expression[expression.length - 1];
    if (last && (/\d/.test(last) || last === ')' || last === '%' || last === '.')) {
      setExpression(`${expression}×(`);
    } else {
      setExpression(`${expression}(`);
    }
  };

  const inputCloseParen = () => {
    if (error || committed !== null || matchingOpenParens(expression) <= 0) return;
    const last = expression[expression.length - 1];
    if (!last || isRawOperator(last) || last === '(') return;
    setExpression(`${expression})`);
  };

  const inputPercent = () => {
    if (error || committed !== null) return;
    const last = expression[expression.length - 1];
    if (last && (/\d/.test(last) || last === ')' || last === '%' || last === '.')) {
      setExpression(`${expression}%`);
    }
  };

  const inputNegate = () => {
    if (committed !== null) {
      setExpression(toggleTrailingSign(committed));
      setCommitted(null);
      setError(null);
      return;
    }
    if (error) {
      resetAll();
      return;
    }
    setExpression((previous) => toggleTrailingSign(previous));
  };

  const inputBackspace = () => {
    if (error) {
      setError(null);
      return;
    }
    if (committed !== null) {
      setExpression(committed.slice(0, -1));
      setCommitted(null);
      return;
    }
    setExpression((previous) => previous.slice(0, -1));
  };

  const evaluate = () => {
    if (error || !expression) return;
    if (committed !== null) {
      setHistory((previous) => previous);
      return;
    }
    const outcome = tryEvaluate(expression);
    if (!outcome.ok || outcome.value === null) {
      setError(outcome.error ?? 'Invalid expression.');
      return;
    }
    const result = formatCalculatorValue(outcome.value);
    setCommitted(result);
    setError(null);
    setHistory((previous) => [`${prettyExpression(expression)} = ${result}`, ...previous].slice(0, 3));
  };

  const pressKey = (key: KeySpec) => {
    switch (key.id) {
      case 'clear':
        resetAll();
        return;
      case 'backspace':
        inputBackspace();
        return;
      case 'lparen':
        inputOpenParen();
        return;
      case 'rparen':
        inputCloseParen();
        return;
      case 'percent':
        inputPercent();
        return;
      case 'negate':
        inputNegate();
        return;
      case 'power':
        inputOperator('^');
        return;
      case 'add':
        inputOperator('+');
        return;
      case 'subtract':
        inputOperator('-');
        return;
      case 'multiply':
        inputOperator('*');
        return;
      case 'divide':
        inputOperator('/');
        return;
      case 'decimal':
        inputDigit('.');
        return;
      case 'equals':
        evaluate();
        return;
      default:
        if (/^\d$/.test(key.id)) inputDigit(key.id);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('button') && (event.key === 'Enter' || event.key === ' ')) return;
    const { key } = event;
    if (/^\d$/.test(key)) {
      event.preventDefault();
      inputDigit(key);
    } else if (key === '.' || key === ',') {
      event.preventDefault();
      inputDigit('.');
    } else if (key === '+' || key === '-' || key === '*' || key === '/' || key === '^') {
      event.preventDefault();
      inputOperator(key);
    } else if (key === 'x' || key === 'X') {
      event.preventDefault();
      inputOperator('*');
    } else if (key === '(') {
      event.preventDefault();
      inputOpenParen();
    } else if (key === ')') {
      event.preventDefault();
      inputCloseParen();
    } else if (key === '%') {
      event.preventDefault();
      inputPercent();
    } else if (key === 'Enter' || key === '=') {
      event.preventDefault();
      evaluate();
    } else if (key === 'Backspace') {
      event.preventDefault();
      inputBackspace();
    } else if (key === 'Escape' || key === 'Delete' || key.toLowerCase() === 'c') {
      event.preventDefault();
      resetAll();
    }
  };

  const handleMouseDown = (event: MouseEvent) => {
    // Keep keyboard focus on the calculator root so typing always works after clicking a key.
    if ((event.target as HTMLElement).closest('button')) event.preventDefault();
  };

  return (
    <div
      className="calc"
      ref={rootRef}
      tabIndex={0}
      role="application"
      aria-label="Calculator"
      onKeyDown={handleKeyDown}
      onMouseDown={handleMouseDown}
      data-testid="calculator-app"
    >
      <div className="calc__display" aria-live="polite">
        <div className="calc__expression" data-testid="calc-expression" title={prettyExpression(expression)}>
          {error ? 'Error' : prettyExpression(expression) || '0'}
        </div>
        <div
          className={`calc__result ${error ? 'is-error' : ''} ${mainDisplay.length > 10 ? 'is-small' : ''}`}
          data-testid="calc-display"
        >
          {mainDisplay || '\u00a0'}
        </div>
        <div className={`calc__hint ${error ? 'is-error' : ''}`}>{hint}</div>
      </div>

      {history.length > 0 && (
        <div className="calc__history" aria-label="Recent calculations">
          {history.map((entry, index) => (
            <span key={`${entry}-${index}`}>{entry}</span>
          ))}
        </div>
      )}

      <div className="calc__keys">
        {KEY_ROWS.flat().map((key) => (
          <button
            key={key.id}
            type="button"
            className={`calc__key calc__key--${key.kind} ${key.wide ? 'calc__key--wide' : ''}`}
            onClick={() => pressKey(key)}
            aria-label={key.ariaLabel ?? key.label}
            data-testid={`calc-key-${key.id}`}
          >
            {key.icon === 'backspace' ? <Delete size={21} aria-hidden="true" /> : key.label}
          </button>
        ))}
      </div>
    </div>
  );
}
