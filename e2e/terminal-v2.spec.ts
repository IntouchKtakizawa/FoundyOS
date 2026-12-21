import { expect, gotoDesktop, launchFromDock, readPersisted, runCommand, test } from './helpers';

test.describe('Terminal v2: tabs, new commands and completion', () => {
  test('keeps independent working folders and output in multiple tabs', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    const input = page.getByTestId('terminal-input');
    const prompt = page.locator('.terminal__form .terminal__prompt');
    const lastOutput = page.locator('.terminal__line--output').last();

    await runCommand(page, 'cd Documents');
    await expect(prompt).toHaveText('foundy@foundyos ~/Documents $');
    await runCommand(page, 'cp Ideas.txt Backup.txt');
    await expect(page.getByTestId('terminal-output')).toContainText("Copied 'Ideas.txt' to 'Backup.txt'");

    // A new tab starts in the home folder.
    await page.getByTestId('terminal-new-tab').click();
    await expect(page.getByTestId('terminal-tab-0')).toBeVisible();
    await expect(page.getByTestId('terminal-tab-1')).toBeVisible();
    await expect(prompt).toHaveText('foundy@foundyos ~ $');
    await runCommand(page, 'pwd');
    await expect(lastOutput).toHaveText('/home/foundy');
    await runCommand(page, 'ls');
    await expect(lastOutput).not.toContainText('Backup.txt');

    // The first tab still has its own working folder and files.
    await page.getByTestId('terminal-tab-0').click();
    await expect(prompt).toHaveText('foundy@foundyos ~/Documents $');
    await runCommand(page, 'ls');
    await expect(lastOutput).toContainText('Backup.txt');
    await expect(page.getByTestId('terminal-output')).toContainText("Copied 'Ideas.txt' to 'Backup.txt'");
    await expect(input).toBeFocused();

    // Closing a tab leaves the remaining tab usable.
    await page.getByTestId('terminal-tab-close-1').click();
    await expect(page.getByTestId('terminal-tab-1')).toHaveCount(0);
    await expect(page.getByTestId('terminal-tab-close-0')).toHaveCount(0);
    await expect(prompt).toHaveText('foundy@foundyos ~/Documents $');
  });

  test('runs cp, mv, grep, find, head, tail, wc, history, sysinfo and theme', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    const lastOutput = page.locator('.terminal__line--output').last();
    const lastError = page.locator('.terminal__line--error').last();

    await runCommand(page, 'mkdir Work');
    await runCommand(page, 'cd Work');
    await runCommand(page, 'echo alpha line > a.txt');
    await runCommand(page, 'echo beta > b.txt');
    await runCommand(page, 'cp a.txt c.txt');
    await runCommand(page, 'mv b.txt d.txt');
    await runCommand(page, 'ls');
    await expect(lastOutput).toContainText('a.txt');
    await expect(lastOutput).toContainText('c.txt');
    await expect(lastOutput).toContainText('d.txt');
    await expect(lastOutput).not.toContainText('b.txt');

    await runCommand(page, 'grep -n alpha c.txt');
    await expect(lastOutput).toHaveText('1:alpha line');
    await runCommand(page, 'head -n 1 c.txt');
    await expect(lastOutput).toHaveText('alpha line');
    await runCommand(page, 'tail -n 1 d.txt');
    await expect(lastOutput).toHaveText('beta');
    await runCommand(page, 'wc c.txt');
    await expect(lastOutput).toHaveText(/^1 2 \d+ c\.txt$/);

    await runCommand(page, 'find . c');
    await expect(lastOutput).toContainText('/home/foundy/Work/c.txt');
    await expect(lastOutput).not.toContainText('d.txt');
    await runCommand(page, 'find -name "*.txt"');
    await expect(lastOutput).toContainText('/home/foundy/Work/a.txt');
    await expect(lastOutput).toContainText('/home/foundy/Work/c.txt');

    await runCommand(page, 'history');
    await expect(lastOutput).toContainText('cp a.txt c.txt');
    await expect(lastOutput).toContainText('find -name "*.txt"');

    await runCommand(page, 'sysinfo');
    await expect(lastOutput).toContainText('FoundyOS 2.0.0');
    await expect(lastOutput).toContainText(/Viewport: \d+×\d+ \(browser-reported\)/);
    await expect(lastOutput).toContainText('does not control your real device');

    await runCommand(page, 'neofetch');
    await expect(lastOutput).toContainText('FoundyOS');
    await expect(lastOutput).toContainText('Glasswave');

    // The theme command updates the real system setting.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await runCommand(page, 'theme light');
    await expect(page.getByTestId('terminal-output')).toContainText('Theme set to light.');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect((await readPersisted(page)).settings.theme).toBe('light');
    await runCommand(page, 'theme');
    await expect(page.getByTestId('terminal-output')).toContainText('Current theme: light');
    await runCommand(page, 'theme neon');
    await expect(lastError).toHaveText("theme: unknown theme 'neon'. Use dark, light or system.");

    // Unsafe moves and copies fail without changing the filesystem.
    await runCommand(page, 'cd ..');
    await runCommand(page, 'mv Documents Documents/Inner');
    await expect(lastError).toContainText('cannot be moved into itself');
    await runCommand(page, 'cp Documents Backup');
    await expect(lastError).toHaveText("cp: -r not specified; omitting directory 'Documents'");
    await runCommand(page, 'wc');
    await expect(lastError).toHaveText('wc: missing file operand');
  });

  test('Tab completes commands and paths, and lists ambiguous candidates', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    const input = page.getByTestId('terminal-input');
    const output = page.getByTestId('terminal-output');

    await input.fill('ec');
    await input.press('Tab');
    await expect(input).toHaveValue('echo ');
    await input.fill('');

    await input.fill('c');
    await input.press('Tab');
    await expect(output).toContainText('cat');
    await expect(output).toContainText('clear');
    await expect(input).toHaveValue('c');
    await input.fill('');

    await input.fill('cat Desktop/Wel');
    await input.press('Tab');
    await expect(input).toHaveValue('cat Desktop/Welcome.md ');
    await input.press('Enter');
    await expect(page.locator('.terminal__line--output').last()).toContainText('# Welcome to FoundyOS');
    await expect(input).toHaveValue('');

    await input.fill('cd Doc');
    await input.press('Tab');
    await expect(input).toHaveValue('cd Documents/');
    await input.press('Enter');
    await expect(page.locator('.terminal__form .terminal__prompt')).toHaveText('foundy@foundyos ~/Documents $');

    await input.fill('cat Nope');
    await input.press('Tab');
    await expect(input).toHaveValue('cat Nope');
  });
});
