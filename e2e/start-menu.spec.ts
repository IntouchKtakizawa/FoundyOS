import { expect, gotoDesktop, test } from './helpers';

test.describe('Start menu', () => {
  test('opens from the dock and top bar, lists pinned apps and recent files', async ({ page }) => {
    await gotoDesktop(page);
    const menu = page.getByTestId('start-menu');

    await page.getByTestId('dock-start').click();
    await expect(menu).toBeVisible();
    await expect(page.getByTestId('start-search')).toBeFocused();

    for (const app of ['files', 'terminal', 'editor', 'calculator', 'monitor', 'settings', 'snake']) {
      await expect(menu.getByTestId(`start-app-${app}`)).toBeVisible();
    }
    // The three most recently updated files are shown when there is no query.
    await expect(menu.getByTestId('start-file-file-todo')).toBeVisible();
    await expect(menu.getByTestId('start-file-file-palette')).toBeVisible();
    await expect(menu.getByTestId('start-file-file-hello')).toBeVisible();
    await expect(menu.getByTestId('start-file-file-welcome')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // The top bar search button opens the same menu.
    await page.getByTestId('topbar-search').click();
    await expect(menu).toBeVisible();
    await expect(page.getByTestId('start-search')).toBeFocused();

    // Clicking the dimmed backdrop closes it.
    await page.getByTestId('shell-backdrop').click({ position: { x: 24, y: 500 } });
    await expect(menu).toHaveCount(0);
  });

  test('pinned app cards launch apps and close the menu', async ({ page }) => {
    await gotoDesktop(page);
    await page.getByTestId('dock-start').click();
    await page.getByTestId('start-app-calculator').click();

    await expect(page.getByTestId('start-menu')).toHaveCount(0);
    await expect(page.getByTestId('window-calculator')).toBeVisible();
    await expect(page.getByTestId('window-calculator')).toHaveAttribute('data-active', 'true');

    await page.getByTestId('dock-start').click();
    await page.getByTestId('start-app-snake').click();
    await expect(page.getByTestId('window-snake')).toBeVisible();
  });

  test('recent files open in their apps', async ({ page }) => {
    await gotoDesktop(page);
    await page.getByTestId('dock-start').click();
    await page.getByTestId('start-file-file-todo').click();

    await expect(page.getByTestId('start-menu')).toHaveCount(0);
    await expect(page.getByTestId('window-editor')).toBeVisible();
    await expect(page.getByTestId('editor-textarea')).toHaveValue(/Beat the Snake high score/);
  });

  test('search filters apps and files, and keyboard navigation opens the active result', async ({ page }) => {
    await gotoDesktop(page);
    const menu = page.getByTestId('start-menu');
    const search = page.getByTestId('start-search');

    await page.getByTestId('dock-start').click();
    await search.fill('calc');
    await expect(menu.getByTestId('start-app-calculator')).toBeVisible();
    await expect(menu.getByTestId('start-app-files')).toHaveCount(0);
    await expect(menu.getByTestId('start-file-file-welcome')).toHaveCount(0);

    await search.fill('terminal');
    await expect(menu.getByTestId('start-app-terminal')).toBeVisible();
    await expect(menu.getByTestId('start-app-calculator')).toHaveCount(0);
    await expect(menu.getByTestId('start-file-file-todo')).toHaveCount(0);

    // A query that matches nothing shows the empty state, which can be cleared.
    await search.fill('zzzz-nothing');
    await expect(page.getByTestId('start-empty')).toBeVisible();
    await expect(page.getByTestId('start-empty')).toContainText('No matches for “zzzz-nothing”');
    await page.getByRole('button', { name: 'Show pinned apps' }).click();
    await expect(search).toHaveValue('');
    await expect(menu.getByTestId('start-app-files')).toBeVisible();

    // Files results include folders and files.
    await search.fill('hello');
    await expect(menu.getByTestId('start-file-file-hello')).toBeVisible();
    await expect(menu.getByTestId('start-app-files')).toHaveCount(0);

    // Enter opens the highlighted result; the single file result is highlighted.
    await search.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('window-editor')).toBeVisible();
    await expect(page.getByTestId('editor-textarea')).toHaveValue('Hello from FoundyOS!\n');
    await expect(page.locator('.editor__doc-name')).toHaveText('hello.txt');
  });

  test('arrow keys move the highlight and Enter launches the highlighted app', async ({ page }) => {
    await gotoDesktop(page);
    await page.getByTestId('dock-start').click();
    const search = page.getByTestId('start-search');

    // Without a query the pinned apps come first: files, terminal, editor, ...
    await expect(page.getByTestId('start-app-files')).toHaveClass(/is-active/);
    await search.press('ArrowDown');
    await expect(page.getByTestId('start-app-terminal')).toHaveClass(/is-active/);
    await search.press('ArrowDown');
    await expect(page.getByTestId('start-app-editor')).toHaveClass(/is-active/);
    await search.press('ArrowUp');
    await expect(page.getByTestId('start-app-terminal')).toHaveClass(/is-active/);
    await search.press('Enter');

    await expect(page.getByTestId('start-menu')).toHaveCount(0);
    await expect(page.getByTestId('window-terminal')).toBeVisible();
  });

  test('folder results open Files at that folder', async ({ page }) => {
    await gotoDesktop(page);
    await page.getByTestId('dock-start').click();
    await page.getByTestId('start-search').fill('projects');

    // No app matches "projects", so the folder is the first result.
    const folder = page.getByTestId('start-file-projects');
    await expect(folder).toBeVisible();
    await expect(folder).toHaveClass(/is-active/);
    await folder.click();

    await expect(page.getByTestId('start-menu')).toHaveCount(0);
    await expect(page.getByTestId('window-files')).toBeVisible();
    await expect(page.getByTestId('file-item-hello.txt')).toBeVisible();
    await expect(page.locator('.files__status-path')).toHaveText('/home/foundy/Projects');
  });

  test('Ctrl+K / Cmd+K toggles the Start menu', async ({ page }) => {
    await gotoDesktop(page);
    const menu = page.getByTestId('start-menu');

    await page.keyboard.press('Control+k');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(menu).toHaveCount(0);

    await page.keyboard.press('Meta+k');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });
});
