import { expect, gotoDesktop, launchFromDock, runCommand, test } from './helpers';

test.describe('Terminal', () => {
  test('opens with a welcome message and prompt in the home folder', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');

    await expect(page.getByTestId('terminal-input')).toBeFocused();
    await expect(page.getByTestId('terminal-output')).toContainText('FoundyOS Terminal');
    await expect(page.locator('.terminal__form .terminal__prompt')).toHaveText('foundy@foundyos ~ $');

    await runCommand(page, 'whoami');
    await expect(page.locator('.terminal__line--output').last()).toHaveText('foundy');

    await runCommand(page, 'pwd');
    await expect(page.locator('.terminal__line--output').last()).toHaveText('/home/foundy');
  });

  test('runs the core command set and keeps the filesystem in sync with Files and Text Editor', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    const output = page.getByTestId('terminal-output');
    const lastOutput = page.locator('.terminal__line--output').last();
    const promptLabel = page.locator('.terminal__form .terminal__prompt');

    // mkdir, cd and the dynamic prompt.
    await runCommand(page, 'mkdir Notes');
    await runCommand(page, 'cd Notes');
    await expect(promptLabel).toHaveText('foundy@foundyos ~/Notes $');
    await runCommand(page, 'pwd');
    await expect(lastOutput).toHaveText('/home/foundy/Notes');

    await runCommand(page, 'touch empty.txt');
    await runCommand(page, 'echo hello world > note.txt');
    await runCommand(page, 'cat note.txt');
    await expect(lastOutput).toHaveText('hello world');

    await runCommand(page, 'ls');
    await expect(lastOutput).toContainText('empty.txt');
    await expect(lastOutput).toContainText('note.txt');

    // Typed commands are echoed with the prompt that was active at the time.
    const catLine = output.locator('.terminal__line--command').filter({ hasText: 'cat note.txt' });
    await expect(catLine).toHaveCount(1);
    await expect(catLine.locator('.terminal__prompt')).toHaveText('foundy@foundyos ~/Notes $');
    await expect(catLine.locator('.terminal__command-text')).toHaveText('cat note.txt');

    // Files sees the folder and its contents.
    await launchFromDock(page, 'files');
    await expect(page.getByTestId('file-item-Notes')).toBeVisible();
    await page.getByTestId('file-item-Notes').dblclick();
    await expect(page.getByTestId('file-item-note.txt')).toBeVisible();
    await expect(page.getByTestId('file-item-empty.txt')).toBeVisible();

    // Opening the file created from the shell shows its content in Text Editor.
    await page.getByTestId('file-item-note.txt').dblclick();
    await expect(page.getByTestId('window-editor')).toBeVisible();
    await expect(page.getByTestId('editor-textarea')).toHaveValue('hello world\n');
    await expect(page.locator('.editor__doc-name')).toHaveText('note.txt');
  });

  test('reports unknown commands and errors without crashing', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');

    await runCommand(page, 'frobnicate');
    await expect(page.locator('.terminal__line--error').last()).toHaveText(
      'foundysh: command not found: frobnicate. Type "help" for a list of commands.',
    );

    await runCommand(page, 'cat missing.txt');
    await expect(page.locator('.terminal__line--error').last()).toHaveText(
      'cat: missing.txt: No such file or directory',
    );

    await runCommand(page, 'cd nowhere');
    await expect(page.locator('.terminal__line--error').last()).toContainText('cd:');
    await expect(page.locator('.terminal__form .terminal__prompt')).toHaveText('foundy@foundyos ~ $');

    await runCommand(page, 'mkdir Documents');
    await expect(page.locator('.terminal__line--error').last()).toHaveText(
      "mkdir: cannot create directory 'Documents': File exists",
    );

    // The shell is still usable afterwards.
    await runCommand(page, 'echo still alive');
    await expect(page.locator('.terminal__line--output').last()).toHaveText('still alive');
  });

  test('help lists the available commands', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');

    await runCommand(page, 'help');
    const help = page.locator('.terminal__line--output').last();
    for (const command of ['help', 'ls', 'cd', 'pwd', 'mkdir', 'touch', 'echo', 'cat', 'rm', 'rmdir', 'tree', 'clear', 'whoami', 'date', 'neofetch']) {
      await expect(help).toContainText(command);
    }
  });

  test('clear empties the screen and ArrowUp recalls previous commands', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    const input = page.getByTestId('terminal-input');

    await runCommand(page, 'echo first');
    await runCommand(page, 'echo second');
    await expect(page.locator('.terminal__line').first()).toBeVisible();

    // ArrowUp walks back through history, ArrowDown walks forward again.
    await input.press('ArrowUp');
    await expect(input).toHaveValue('echo second');
    await input.press('ArrowUp');
    await expect(input).toHaveValue('echo first');
    await input.press('ArrowDown');
    await expect(input).toHaveValue('echo second');
    await input.press('ArrowDown');
    await expect(input).toHaveValue('');

    // Submitting the recalled command works like typing it again.
    await input.press('ArrowUp');
    await input.press('Enter');
    await expect(input).toHaveValue('');
    await expect(page.locator('.terminal__line--output').last()).toHaveText('second');

    await runCommand(page, 'clear');
    await expect(page.locator('.terminal__line')).toHaveCount(0);
    await expect(input).toBeFocused();

    // Ctrl+L also clears the screen.
    await runCommand(page, 'echo again');
    await expect(page.locator('.terminal__line--output').last()).toHaveText('again');
    await input.press('Control+l');
    await expect(page.locator('.terminal__line')).toHaveCount(0);
  });

  test('supports folders, removal and tree output', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    const lastOutput = page.locator('.terminal__line--output').last();

    await runCommand(page, 'mkdir -p Work/Notes');
    await runCommand(page, 'cd Work/Notes');
    await runCommand(page, 'echo todo > list.txt');
    await runCommand(page, 'cd ~');
    await expect(page.locator('.terminal__form .terminal__prompt')).toHaveText('foundy@foundyos ~ $');

    await runCommand(page, 'tree Work');
    await expect(lastOutput).toContainText('Work');
    await expect(lastOutput).toContainText('Notes');
    await expect(lastOutput).toContainText('list.txt');

    await runCommand(page, 'rmdir Work');
    await expect(page.locator('.terminal__line--error').last()).toContainText('rmdir');

    await runCommand(page, 'rm -rf Work');
    await runCommand(page, 'ls');
    await expect(lastOutput).not.toContainText('Work');

    await runCommand(page, 'neofetch');
    await expect(lastOutput).toContainText('FoundyOS');
  });
});
