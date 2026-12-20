import { expect, gotoDesktop, launchFromDock, test } from './helpers';

test.describe('Notification centre', () => {
  test('opens with two unread notifications and closes with Escape', async ({ page }) => {
    await gotoDesktop(page);
    const badge = page.getByTestId('notifications-badge');
    const center = page.getByTestId('notification-center');

    await expect(badge).toHaveText('2');
    await expect(page.getByTestId('notifications-button')).toHaveAttribute('aria-label', 'Notifications, 2 unread');

    await page.getByTestId('notifications-button').click();
    await expect(center).toBeVisible();
    await expect(page.getByTestId('notifications-summary')).toHaveText('2 unread');
    await expect(page.getByTestId('notification-welcome')).toHaveClass(/is-unread/);
    await expect(page.getByTestId('notification-tip-terminal')).toHaveClass(/is-unread/);
    await expect(page.getByTestId('notification-welcome')).toContainText('Welcome to FoundyOS');
    await expect(page.getByTestId('notification-tip-terminal')).toContainText('Terminal');

    await page.keyboard.press('Escape');
    await expect(center).toHaveCount(0);

    // Toggling the bell button closes it as well.
    await page.getByTestId('notifications-button').click();
    await expect(center).toBeVisible();
    await page.getByTestId('notifications-button').click();
    await expect(center).toHaveCount(0);
  });

  test('clicking a notification marks it read and opens its app when it has one', async ({ page }) => {
    await gotoDesktop(page);
    const badge = page.getByTestId('notifications-badge');
    const center = page.getByTestId('notification-center');

    await page.getByTestId('notifications-button').click();

    // The welcome notification has no app: it is marked read and the panel stays open.
    await page.getByTestId('notification-welcome').click();
    await expect(page.getByTestId('notification-welcome')).not.toHaveClass(/is-unread/);
    await expect(page.getByTestId('notification-tip-terminal')).toHaveClass(/is-unread/);
    await expect(page.getByTestId('notifications-summary')).toHaveText('1 unread');
    await expect(badge).toHaveText('1');
    await expect(center).toBeVisible();
    await expect(page.getByTestId('window-editor')).toHaveCount(0);
    await expect(page.getByTestId('window-terminal')).toHaveCount(0);

    // The terminal tip opens Terminal and closes the panel.
    await page.getByTestId('notification-tip-terminal').click();
    await expect(center).toHaveCount(0);
    await expect(page.getByTestId('window-terminal')).toBeVisible();
    await expect(page.getByTestId('window-terminal')).toHaveAttribute('data-active', 'true');
    await expect(badge).toHaveCount(0);

    // Read state is remembered when the panel is reopened.
    await page.getByTestId('notifications-button').click();
    await expect(page.getByTestId('notifications-summary')).toHaveText('All caught up');
    await expect(page.getByTestId('notification-welcome')).not.toHaveClass(/is-unread/);
    await expect(page.getByTestId('notification-tip-terminal')).not.toHaveClass(/is-unread/);
    await expect(page.getByTestId('notifications-mark-all')).toBeDisabled();
    await expect(page.getByTestId('notifications-button')).toHaveAttribute('aria-label', 'Notifications');
  });

  test('mark all as read and clearing notifications', async ({ page }) => {
    await gotoDesktop(page);
    const badge = page.getByTestId('notifications-badge');
    const center = page.getByTestId('notification-center');

    await page.getByTestId('notifications-button').click();
    await page.getByTestId('notifications-mark-all').click();
    await expect(page.getByTestId('notifications-summary')).toHaveText('All caught up');
    await expect(badge).toHaveCount(0);
    await expect(page.getByTestId('notification-welcome')).not.toHaveClass(/is-unread/);
    await expect(page.getByTestId('notifications-mark-all')).toBeDisabled();

    // Clearing removes every notification and shows the empty state.
    await expect(page.getByTestId('notifications-clear')).toBeEnabled();
    await page.getByTestId('notifications-clear').click();
    await expect(page.getByTestId('notifications-empty')).toBeVisible();
    await expect(page.getByTestId('notifications-summary')).toHaveText('No notifications');
    await expect(page.locator('.notification')).toHaveCount(0);
    await expect(page.getByTestId('notifications-mark-all')).toBeDisabled();
    await expect(page.getByTestId('notifications-clear')).toBeDisabled();
    await expect(center).toBeVisible();

    // The cleared state survives a reload.
    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('notifications-badge')).toHaveCount(0);
    await page.getByTestId('notifications-button').click();
    await expect(page.getByTestId('notifications-empty')).toBeVisible();
    await expect(page.getByTestId('notifications-summary')).toHaveText('No notifications');
  });

  test('app actions add new unread notifications at the top', async ({ page }) => {
    await gotoDesktop(page);
    const badge = page.getByTestId('notifications-badge');

    // Creating a folder in Files records a notification.
    await launchFromDock(page, 'files');
    await page.getByTestId('files-new-folder').click();
    await page.getByTestId('files-dialog-input').fill('Inbox');
    await page.getByTestId('files-dialog-submit').click();
    await expect(page.getByTestId('file-item-Inbox')).toBeVisible();
    await expect(badge).toHaveText('3');

    // Deleting it records another notification on top.
    await page.getByTestId('files-action-delete').click();
    await page.getByTestId('files-delete-confirm').click();
    await expect(page.getByTestId('file-item-Inbox')).toHaveCount(0);
    await expect(badge).toHaveText('4');

    await page.getByTestId('notifications-button').click();
    const items = page.locator('.notification');
    await expect(items).toHaveCount(4);
    await expect(items.nth(0)).toContainText('Item deleted');
    await expect(items.nth(0)).toContainText('Inbox');
    await expect(items.nth(0)).toHaveClass(/is-unread/);
    await expect(items.nth(1)).toContainText('Folder created');
    await expect(items.nth(1)).toHaveClass(/is-unread/);
    await expect(page.getByTestId('notifications-summary')).toHaveText('4 unread');

    // Clicking the newest notification marks it read and brings its app (Files) to the front.
    await items.nth(0).click();
    await expect(page.getByTestId('notification-center')).toHaveCount(0);
    await expect(page.getByTestId('window-files')).toHaveAttribute('data-active', 'true');
    await expect(badge).toHaveText('3');

    // The read notification is now shown without the unread styling.
    await page.getByTestId('notifications-button').click();
    await expect(page.locator('.notification').nth(0)).not.toHaveClass(/is-unread/);
    await expect(page.getByTestId('notifications-summary')).toHaveText('3 unread');
  });
});
