import { expect, gotoDesktop, launchFromDock, test } from './helpers';

test.describe('Calculator', () => {
  test('computes with the keypad and keeps a history of recent calculations', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'calculator');

    const display = page.getByTestId('calc-display');
    const expression = page.getByTestId('calc-expression');
    const history = page.locator('.calc__history span');
    const press = async (...keys: string[]) => {
      for (const key of keys) await page.getByTestId(`calc-key-${key}`).click();
    };

    await expect(display).toHaveText('0');
    await expect(expression).toHaveText('0');
    await expect(page.locator('.calc__history')).toHaveCount(0);

    // 7 × 8 = 56
    await press('7', 'multiply', '8');
    await expect(expression).toHaveText('7×8');
    await expect(display).toHaveText('56'); // live preview before committing
    await press('equals');
    await expect(display).toHaveText('56');
    await expect(expression).toHaveText('7×8');
    await expect(history).toHaveCount(1);
    await expect(history.first()).toHaveText('7×8 = 56');
    await expect(page.locator('.calc__hint')).toHaveText('Press AC or start typing a new calculation');

    // Continue from the result: 56 + 2 = 58
    await press('add', '2');
    await expect(expression).toHaveText('56+2');
    await press('equals');
    await expect(display).toHaveText('58');
    await expect(history).toHaveCount(2);
    await expect(history.nth(0)).toHaveText('56+2 = 58');
    await expect(history.nth(1)).toHaveText('7×8 = 56');

    // AC resets the display and expression.
    await press('clear');
    await expect(display).toHaveText('0');
    await expect(expression).toHaveText('0');

    // Backspace removes the last character.
    await press('1', '2', '3', 'backspace');
    await expect(expression).toHaveText('12');
    await press('clear');
  });

  test('supports keyboard input, parentheses, powers, percent, sign and decimals', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'calculator');
    const display = page.getByTestId('calc-display');
    const expression = page.getByTestId('calc-expression');
    const press = async (...keys: string[]) => {
      for (const key of keys) await page.getByTestId(`calc-key-${key}`).click();
    };

    // The app root is focused on open, so typing works straight away.
    await page.keyboard.type('8/2');
    await expect(expression).toHaveText('8÷2');
    await page.keyboard.press('Enter');
    await expect(display).toHaveText('4');

    // Escape clears, and keyboard input keeps working after clicking buttons.
    await page.keyboard.press('Escape');
    await expect(display).toHaveText('0');
    await press('1');
    await page.keyboard.type('+2');
    await page.keyboard.press('Enter');
    await expect(display).toHaveText('3');

    // (2 + 3) ^ 2 = 25
    await press('clear', 'lparen', '2', 'add', '3', 'rparen', 'power', '2');
    await expect(expression).toHaveText('(2+3)^2');
    await press('equals');
    await expect(display).toHaveText('25');

    // 50 × 10% = 5
    await press('clear', '5', '0', 'multiply', '1', '0', 'percent');
    await expect(expression).toHaveText('50×10%');
    await press('equals');
    await expect(display).toHaveText('5');

    // Negating: 9 → −9, then + 4 = −5
    await press('clear', '9', 'negate');
    await expect(expression).toHaveText('−9');
    await press('add', '4', 'equals');
    await expect(display).toHaveText('-5');

    // Decimals: 1.5 + 2.5 = 4
    await press('clear', '1', 'decimal', '5', 'add', '2', 'decimal', '5', 'equals');
    await expect(display).toHaveText('4');

    // The "x" key types a multiply sign, and Backspace edits the entry in place.
    await press('clear');
    await page.keyboard.type('9x9');
    await expect(expression).toHaveText('9×9');
    await page.keyboard.press('Backspace');
    await expect(expression).toHaveText('9×');
    await page.keyboard.type('8');
    await page.keyboard.press('Enter');
    await expect(display).toHaveText('72');

    // After "=", Backspace trims the result itself, like a desktop calculator.
    await press('clear');
    await page.keyboard.type('9x9');
    await page.keyboard.press('Enter');
    await expect(display).toHaveText('81');
    await page.keyboard.press('Backspace');
    await expect(expression).toHaveText('8');
    await expect(display).toHaveText('8');
    await press('clear');
    await expect(display).toHaveText('0');
  });

  test('shows a friendly error for division by zero and recovers', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'calculator');
    const display = page.getByTestId('calc-display');
    const press = async (...keys: string[]) => {
      for (const key of keys) await page.getByTestId(`calc-key-${key}`).click();
    };

    await press('5', 'divide', '0', 'equals');
    await expect(display).toHaveText('Error');
    await expect(page.getByTestId('calc-expression')).toHaveText('Error');
    await expect(page.locator('.calc__hint')).toHaveText('Cannot divide by zero.');
    await expect(page.locator('.calc__result')).toHaveClass(/is-error/);

    // Pressing a digit starts a fresh calculation.
    await press('7');
    await expect(display).toHaveText('7');
    await expect(page.getByTestId('calc-expression')).toHaveText('7');
    await expect(page.locator('.calc__hint')).toHaveText('Live result');

    // AC recovers as well.
    await press('divide', '0', 'equals');
    await expect(display).toHaveText('Error');
    await press('clear');
    await expect(display).toHaveText('0');
    await expect(page.locator('.calc__result')).not.toHaveClass(/is-error/);
  });
});
