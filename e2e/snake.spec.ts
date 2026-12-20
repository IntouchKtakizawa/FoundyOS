import type { Page } from '@playwright/test';
import { STORAGE_KEY, expect, gotoDesktop, launchFromDock, readPersisted, seedPersisted, test } from './helpers';

/**
 * Make the fruit spawn in a known far corner (19, 19): Math.random always returns
 * almost 1, so the fixed start position is deterministic for every run.
 */
async function pinRandom(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Math.random = () => 0.999;
  });
}

/** Storage may be untouched entirely when nothing durable has changed yet. */
async function persistedScores(page: Page): Promise<Array<{ score: number }> | null> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  if (!raw) return null;
  return (JSON.parse(raw) as { snakeScores: Array<{ score: number }> }).snakeScores;
}

test.describe('Snake', () => {
  test('starts idle, runs, pauses with Space, resumes and auto-pauses when focus moves away', async ({
    page,
  }) => {
    await pinRandom(page);
    await gotoDesktop(page);
    await launchFromDock(page, 'snake');

    const app = page.getByTestId('snake-app');
    const overlay = page.getByTestId('snake-overlay');
    const action = page.getByTestId('snake-action');
    const pause = page.getByTestId('snake-pause');
    const score = page.getByTestId('snake-score');
    const best = page.getByTestId('snake-best');

    // Idle state: overlay with the start action, no pause button, empty leaderboard.
    await expect(app).toHaveAttribute('data-status', 'idle');
    await expect(overlay).toBeVisible();
    await expect(overlay.getByRole('heading')).toHaveText('Ready to play?');
    await expect(action).toHaveText('Start game');
    await expect(pause).toHaveCount(0);
    await expect(score).toHaveText('0');
    await expect(best).toHaveText('0');
    await expect(app).toContainText('No scores yet. Finish a run to claim the top spot.');

    // The board is drawn on a real, square canvas.
    const canvas = page.locator('.snake__canvas');
    await expect(canvas).toHaveAttribute('aria-label', 'Snake board. Score 0.');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(120);
    expect(Math.abs(box!.width - box!.height)).toBeLessThanOrEqual(2);

    // Start: overlay disappears and the pause control appears.
    await action.click();
    await expect(app).toHaveAttribute('data-status', 'running');
    await expect(overlay).toHaveCount(0);
    await expect(pause).toBeVisible();

    // Steer up so the run lasts a little longer before touching a wall.
    await page.keyboard.press('ArrowUp');

    // Space pauses a running game.
    await page.keyboard.press('Space');
    await expect(app).toHaveAttribute('data-status', 'paused');
    await expect(overlay).toBeVisible();
    await expect(overlay.getByRole('heading')).toHaveText('Game paused');
    await expect(action).toHaveText('Resume');
    await expect(pause).toHaveCount(0);

    // While paused the score cannot change.
    await page.waitForTimeout(500);
    await expect(score).toHaveText('0');

    // Resume from the overlay, then pause again with the on-screen button.
    await action.click();
    await expect(app).toHaveAttribute('data-status', 'running');
    await expect(overlay).toHaveCount(0);
    await expect(pause).toBeVisible();
    await page.keyboard.press('ArrowUp');
    await pause.click();
    await expect(app).toHaveAttribute('data-status', 'paused');
    await expect(overlay.getByRole('heading')).toHaveText('Game paused');

    // Resume once more, then move focus to another window: Snake pauses itself.
    await action.click();
    await expect(app).toHaveAttribute('data-status', 'running');
    await page.keyboard.press('ArrowUp');
    await page.getByTestId('dock-files').click();
    await expect(page.getByTestId('window-files')).toHaveAttribute('data-active', 'true');
    await expect(app).toHaveAttribute('data-status', 'paused');
    await expect(overlay.getByRole('heading')).toHaveText('Game paused');

    // Keyboard input is ignored while Snake is not the active window.
    await page.keyboard.press('Space');
    await expect(app).toHaveAttribute('data-status', 'paused');

    // Refocusing Snake keeps the game paused until the player resumes.
    await page.getByTestId('titlebar-snake').click();
    await expect(page.getByTestId('window-snake')).toHaveAttribute('data-active', 'true');
    await expect(app).toHaveAttribute('data-status', 'paused');

    // Space resumes once Snake is active again.
    await page.keyboard.press('Space');
    await expect(app).toHaveAttribute('data-status', 'running');
    await expect(overlay).toHaveCount(0);
  });

  test('a run that ends without scoring shows the game-over overlay and saves nothing', async ({ page }) => {
    await pinRandom(page);
    await gotoDesktop(page);
    await launchFromDock(page, 'snake');

    const app = page.getByTestId('snake-app');
    const overlay = page.getByTestId('snake-overlay');
    const action = page.getByTestId('snake-action');

    await action.click();
    await expect(app).toHaveAttribute('data-status', 'running');

    // Turn upwards and drive straight into the top wall; the fruit sits in the opposite corner.
    await page.keyboard.press('ArrowUp');
    await expect(app).toHaveAttribute('data-status', 'over', { timeout: 8000 });

    await expect(overlay).toBeVisible();
    await expect(overlay.getByRole('heading')).toHaveText('Game over');
    await expect(overlay).toContainText('You scored 0 points. Eat some fruit to get on the board.');
    await expect(action).toHaveText('Play again');
    await expect(page.getByTestId('snake-score')).toHaveText('0');
    await expect(page.getByTestId('snake-best')).toHaveText('0');
    await expect(app).toContainText('No scores yet. Finish a run to claim the top spot.');
    await expect(page.getByTestId('snake-clear-scores')).toHaveCount(0);
    await expect(page.getByTestId('snake-pause')).toHaveCount(0);

    // A zero-point run never reaches the leaderboard.
    const scores = await persistedScores(page);
    if (scores !== null) expect(scores).toEqual([]);

    // Play again starts a fresh run from the idle layout.
    await action.click();
    await expect(app).toHaveAttribute('data-status', 'running');
    await expect(overlay).toHaveCount(0);
    await expect(page.getByTestId('snake-pause')).toBeVisible();
  });

  test('shows persisted high scores best-first and can clear them after confirming', async ({ page }) => {
    await pinRandom(page);
    await seedPersisted(page, (state) => {
      state.snakeScores = [
        { id: 'score-b', score: 3, date: 1_700_000_000_000 },
        { id: 'score-a', score: 7, date: 1_700_100_000_000 },
      ];
    });
    await launchFromDock(page, 'snake');

    const app = page.getByTestId('snake-app');
    const list = page.getByTestId('snake-score-list');
    const rows = list.locator('li');

    await expect(app).toHaveAttribute('data-status', 'idle');
    await expect(page.getByTestId('snake-best')).toHaveText('7');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveClass(/is-top/);
    await expect(rows.nth(0).locator('.snake__score-value')).toHaveText('7');
    await expect(rows.nth(0).locator('.snake__rank')).toHaveText('1');
    await expect(rows.nth(1)).not.toHaveClass(/is-top/);
    await expect(rows.nth(1).locator('.snake__score-value')).toHaveText('3');
    await expect(app).not.toContainText('No scores yet. Finish a run to claim the top spot.');

    // Clearing asks for confirmation first; cancelling keeps the scores.
    await page.getByTestId('snake-clear-scores').click();
    const dialog = page.locator('.dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading')).toHaveText('Clear high scores?');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(rows).toHaveCount(2);
    await expect(page.getByTestId('snake-best')).toHaveText('7');

    // Confirming removes every score from the UI and from storage.
    await page.getByTestId('snake-clear-scores').click();
    await page.getByTestId('snake-clear-confirm').click();
    await expect(dialog).toHaveCount(0);
    await expect(list).toHaveCount(0);
    await expect(app).toContainText('No scores yet. Finish a run to claim the top spot.');
    await expect(page.getByTestId('snake-best')).toHaveText('0');
    await expect(page.getByTestId('snake-clear-scores')).toHaveCount(0);
    expect((await readPersisted(page)).snakeScores).toEqual([]);

    // The cleared leaderboard stays empty after a reload.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await launchFromDock(page, 'snake');
    await expect(app).toContainText('No scores yet. Finish a run to claim the top spot.');
    await expect(page.getByTestId('snake-best')).toHaveText('0');
  });
});
