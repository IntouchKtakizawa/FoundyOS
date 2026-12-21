import { expect, gotoDesktop, launchFromDock, readPersisted, test } from './helpers';

test.describe('Tasks', () => {
  test('adds, filters, completes and clears tasks with validation', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'tasks');

    await expect(page.getByTestId('tasks-empty')).toContainText('No tasks yet');

    // Empty titles are rejected with a readable error.
    await page.getByTestId('tasks-add').click();
    await expect(page.getByTestId('tasks-error')).toHaveText('Task title cannot be empty.');
    await expect(page.getByTestId('tasks-empty')).toBeVisible();

    // Add a detailed task.
    await page.getByTestId('tasks-input').fill('Ship release');
    await page.getByTestId('tasks-priority').selectOption('high');
    await page.getByTestId('tasks-category').fill('Work');
    await page.getByTestId('tasks-due').fill('2030-01-01');
    await page.getByTestId('tasks-add').click();

    const ship = page.getByTestId('task-Ship release');
    await expect(ship).toBeVisible();
    await expect(ship).toContainText('high');
    await expect(ship).toContainText('Work');
    await expect(ship).toContainText(/Due .*2030/);
    await expect(page.getByTestId('tasks-error')).toHaveCount(0);
    await expect(page.getByTestId('tasks-input')).toHaveValue('');

    // Add a second task with defaults.
    await page.getByTestId('tasks-input').fill('Water plants');
    await page.getByTestId('tasks-input').press('Enter');
    await expect(page.getByTestId('task-Water plants')).toBeVisible();
    await expect(page.getByTestId('task-Water plants')).toContainText('medium');
    await expect(page.getByTestId('task-Water plants')).toContainText('General');

    // Completing a task updates the toggle and the filter counts.
    await page.getByTestId('task-toggle-Ship release').click();
    await expect(page.getByTestId('task-toggle-Ship release')).toHaveAttribute('aria-pressed', 'true');
    await expect(ship).toHaveClass(/is-done/);
    await expect(page.getByTestId('tasks-filter-done')).toContainText('Done (1)');

    // Status filters.
    await page.getByTestId('tasks-filter-done').click();
    await expect(ship).toBeVisible();
    await expect(page.getByTestId('task-Water plants')).toHaveCount(0);
    await page.getByTestId('tasks-filter-active').click();
    await expect(ship).toHaveCount(0);
    await expect(page.getByTestId('task-Water plants')).toBeVisible();
    await page.getByTestId('tasks-filter-all').click();
    await expect(ship).toBeVisible();

    // Priority and category filters.
    await page.getByTestId('tasks-priority-filter').selectOption('high');
    await expect(ship).toBeVisible();
    await expect(page.getByTestId('task-Water plants')).toHaveCount(0);
    await page.getByTestId('tasks-priority-filter').selectOption('all');

    await page.getByTestId('tasks-category-filter').selectOption('Work');
    await expect(ship).toBeVisible();
    await expect(page.getByTestId('task-Water plants')).toHaveCount(0);
    await page.getByTestId('tasks-category-filter').selectOption('all');

    // Search with no matches shows an empty state that can reset the filters.
    await page.getByTestId('tasks-search').fill('zzz-nothing');
    await expect(page.getByTestId('tasks-empty')).toContainText('No tasks match these filters');
    await expect(page.getByTestId('task-Ship release')).toHaveCount(0);
    await page.getByRole('button', { name: 'Reset filters' }).click();
    await expect(page.getByTestId('tasks-search')).toHaveValue('');
    await expect(ship).toBeVisible();
    await expect(page.getByTestId('task-Water plants')).toBeVisible();

    await page.getByTestId('tasks-search').fill('water');
    await expect(page.getByTestId('task-Water plants')).toBeVisible();
    await expect(page.getByTestId('task-Ship release')).toHaveCount(0);
    await page.getByTestId('tasks-search').fill('');

    // Clearing completed tasks removes only the done ones and persists the rest.
    await page.getByTestId('tasks-clear-completed').click();
    await expect(page.getByTestId('task-Ship release')).toHaveCount(0);
    await expect(page.getByTestId('task-Water plants')).toBeVisible();
    const saved = await readPersisted(page);
    expect(saved.tasks).toHaveLength(1);
    expect(saved.tasks![0]).toMatchObject({ title: 'Water plants', done: false, priority: 'medium', category: 'General' });
  });

  test('persists tasks across reloads and deletes them', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'tasks');

    await page.getByTestId('tasks-input').fill('Survives reload');
    await page.getByTestId('tasks-add').click();
    await expect(page.getByTestId('task-Survives reload')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await launchFromDock(page, 'tasks');
    await expect(page.getByTestId('task-Survives reload')).toBeVisible();

    await page.getByTestId('task-delete-Survives reload').click();
    await expect(page.getByTestId('task-Survives reload')).toHaveCount(0);
    await expect(page.getByTestId('tasks-empty')).toContainText('No tasks yet');
    const saved = await readPersisted(page);
    expect(saved.tasks).toBeUndefined();
  });
});
