import { STORAGE_KEY, expect, gotoDesktop, launchFromDock, test } from './helpers';

test.describe('System Monitor', () => {
  test('is clearly labelled as simulated and animates its figures', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'monitor');

    const app = page.getByTestId('monitor-app');
    await expect(page.getByTestId('monitor-sim-badge')).toHaveText('Simulated data');
    await expect(app).toContainText('Simulation mode:');
    await expect(app).toContainText('do not measure your real device');
    await expect(page.getByRole('img', { name: /^Simulated CPU usage, currently \d/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /^Simulated memory usage, currently \d/ })).toBeVisible();
    await expect(page.getByTestId('monitor-toggle')).toContainText('Pause simulation');

    const cpu = page.getByTestId('monitor-cpu-value');
    const ram = page.getByTestId('monitor-ram-value');
    const readValues = async () => `${await cpu.textContent()}|${await ram.textContent()}`;

    // Values update every second while the simulation is running.
    const initial = await readValues();
    await expect.poll(readValues, { timeout: 8000, intervals: [250, 250, 500, 500] }).not.toBe(initial);
  });

  test('pauses and resumes the simulation on demand', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'monitor');

    const cpu = page.getByTestId('monitor-cpu-value');
    const ram = page.getByTestId('monitor-ram-value');
    const toggle = page.getByTestId('monitor-toggle');
    const readValues = async () => `${await cpu.textContent()}|${await ram.textContent()}`;

    await toggle.click();
    await expect(toggle).toContainText('Resume simulation');

    // Let any tick that was already in flight land, then confirm the figures hold still.
    await page.waitForTimeout(1200);
    const frozen = await readValues();
    await page.waitForTimeout(1600);
    expect(await readValues()).toBe(frozen);

    await toggle.click();
    await expect(toggle).toContainText('Pause simulation');
    await expect.poll(readValues, { timeout: 8000, intervals: [250, 250, 500] }).not.toBe(frozen);
  });
});

test.describe('Settings', () => {
  test('applies theme, accent and wallpaper instantly', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'settings');

    const html = page.locator('html');
    await expect(page.getByTestId('settings-section-appearance')).toBeVisible();
    await expect(page.getByTestId('settings-theme-dark')).toHaveAttribute('aria-checked', 'true');

    // Theme.
    await page.getByTestId('settings-theme-light').click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(page.getByTestId('settings-theme-light')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('settings-theme-dark')).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('theme-toggle')).toHaveAttribute('aria-label', 'Switch to dark theme');

    await page.getByTestId('settings-theme-dark').click();
    await expect(html).toHaveAttribute('data-theme', 'dark');

    // "System" follows the OS colour scheme and reacts when it changes.
    await page.getByTestId('settings-theme-system').click();
    await expect(html).toHaveAttribute('data-theme', 'light'); // Playwright defaults to a light scheme
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: null });

    // Accent colour updates the root attribute and the CSS custom property.
    await page.getByTestId('settings-accent-rose').click();
    await expect(html).toHaveAttribute('data-accent', 'rose');
    await expect(page.getByTestId('settings-accent-rose')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('settings-accent-violet')).toHaveAttribute('aria-pressed', 'false');
    const accent = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    );
    expect(accent).toBe('#f43f5e');

    await page.getByTestId('settings-accent-blue').click();
    await expect(html).toHaveAttribute('data-accent', 'blue');
    const blueAccent = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    );
    expect(blueAccent).toBe('#3b82f6');

    // Wallpaper.
    await page.getByTestId('settings-wallpaper-ocean').click();
    await expect(html).toHaveAttribute('data-wallpaper', 'ocean');
    await page.getByTestId('settings-wallpaper-forest').click();
    await expect(html).toHaveAttribute('data-wallpaper', 'forest');
  });

  test('accessibility toggles update the document and reduce motion stops wallpaper animations', async ({
    page,
  }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'settings');
    const html = page.locator('html');
    const orbAnimation = () =>
      page.locator('.wallpaper__orb').first().evaluate((element) => getComputedStyle(element).animationName);

    // Animations are running by default.
    expect(await orbAnimation()).not.toBe('none');

    await page.getByTestId('settings-nav-accessibility').click();
    await expect(page.getByTestId('settings-section-accessibility')).toBeVisible();

    const toggles: Array<[string, string]> = [
      ['reduceMotion', 'data-reduce-motion'],
      ['highContrast', 'data-high-contrast'],
      ['largeText', 'data-large-text'],
      ['reduceTransparency', 'data-reduce-transparency'],
    ];

    for (const [key, attribute] of toggles) {
      const toggle = page.getByTestId(`settings-toggle-${key}`);
      await expect(toggle).toHaveAttribute('aria-checked', 'false');
      await expect(html).toHaveAttribute(attribute, 'false');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-checked', 'true');
      await expect(html).toHaveAttribute(attribute, 'true');
    }

    // Reduce motion pauses the drifting wallpaper shapes.
    expect(await orbAnimation()).toBe('none');

    // Toggling back off restores the animation and the attribute.
    const motion = page.getByTestId('settings-toggle-reduceMotion');
    await motion.click();
    await expect(motion).toHaveAttribute('aria-checked', 'false');
    await expect(html).toHaveAttribute('data-reduce-motion', 'false');
    expect(await orbAnimation()).not.toBe('none');
  });

  test('settings persist across reloads', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'settings');
    const html = page.locator('html');

    await page.getByTestId('settings-theme-light').click();
    await page.getByTestId('settings-accent-teal').click();
    await page.getByTestId('settings-wallpaper-sunset').click();

    await page.getByTestId('settings-nav-accessibility').click();
    await page.getByTestId('settings-toggle-reduceMotion').click();
    await page.getByTestId('settings-toggle-largeText').click();

    await expect(html).toHaveAttribute('data-theme', 'light');

    await page.reload();
    await expect(page.getByTestId('os-root')).toBeVisible();

    await expect(html).toHaveAttribute('data-theme', 'light');
    await expect(html).toHaveAttribute('data-accent', 'teal');
    await expect(html).toHaveAttribute('data-wallpaper', 'sunset');
    await expect(html).toHaveAttribute('data-reduce-motion', 'true');
    await expect(html).toHaveAttribute('data-large-text', 'true');
    await expect(html).toHaveAttribute('data-high-contrast', 'false');
    await expect(html).toHaveAttribute('data-reduce-transparency', 'false');

    // The Settings UI reflects the restored values too.
    await launchFromDock(page, 'settings');
    await expect(page.getByTestId('settings-theme-light')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('settings-accent-teal')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('settings-wallpaper-sunset')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('settings-wallpaper-aurora')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('settings-nav-accessibility').click();
    await expect(page.getByTestId('settings-toggle-reduceMotion')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('settings-toggle-largeText')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('settings-toggle-highContrast')).toHaveAttribute('aria-checked', 'false');
  });

  test('reset restores defaults and clearing all data wipes storage', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'settings');
    const html = page.locator('html');

    // Change a few things, then reset from the Appearance section.
    await page.getByTestId('settings-theme-light').click();
    await page.getByTestId('settings-accent-amber').click();
    await page.getByTestId('settings-wallpaper-forest').click();
    await expect(html).toHaveAttribute('data-theme', 'light');

    await page.getByRole('button', { name: 'Reset settings to defaults' }).click();
    await expect(page.locator('.settings__toast')).toHaveText('Settings restored to defaults');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(html).toHaveAttribute('data-accent', 'violet');
    await expect(html).toHaveAttribute('data-wallpaper', 'aurora');
    await expect(page.getByTestId('settings-theme-dark')).toHaveAttribute('aria-checked', 'true');

    // Change things again, then wipe everything from the About & data section.
    await page.getByTestId('settings-wallpaper-ocean').click();
    await page.getByTestId('settings-nav-accessibility').click();
    await page.getByTestId('settings-toggle-highContrast').click();
    await expect(html).toHaveAttribute('data-wallpaper', 'ocean');
    await expect(html).toHaveAttribute('data-high-contrast', 'true');

    await page.getByTestId('settings-nav-about').click();
    await expect(page.getByTestId('settings-section-about')).toBeVisible();
    await page.getByTestId('settings-clear-data').click();
    await expect(page.locator('.dialog h3')).toHaveText('Clear all FoundyOS data?');

    // Cancel keeps everything.
    await page.locator('.dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.dialog')).toHaveCount(0);
    await expect(html).toHaveAttribute('data-wallpaper', 'ocean');

    // Confirming removes the stored snapshot and reloads with fresh defaults.
    await page.getByTestId('settings-clear-data').click();
    await page.getByTestId('settings-clear-confirm').click();

    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'aurora');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByTestId('os-root')).toBeVisible();
    await expect(page.getByTestId('window-settings')).toHaveCount(0);
    await expect(page.getByTestId('notifications-badge')).toHaveText('2');
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBeNull();
  });
});
