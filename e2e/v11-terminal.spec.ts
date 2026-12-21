import type { Page } from '@playwright/test';
import { closeWindow, expect, gotoDesktop, launchFromDock, runCommand, test } from './helpers';

/**
 * v1.1 Terminal (foundysh) coverage: the new file commands (cp, mv, find, grep,
 * head, tail, wc), pipelines, aliases, environment variables, history and Tab
 * completion. Unit-level behaviour lives in tests/terminal-v2.test.ts.
 */

const output = (page: Page) => page.getByTestId('terminal-output');
const outputLines = (page: Page) => page.locator('.terminal__line--output');
const lastOutput = (page: Page) => outputLines(page).last();
/** cp and mv report what they did on a success line, rendered separately from plain output. */
const lastSuccess = (page: Page) => page.locator('.terminal__line--success').last();
const lastError = (page: Page) => page.locator('.terminal__line--error').last();
const prompt = (page: Page) => page.locator('.terminal__form .terminal__prompt');
const input = (page: Page) => page.getByTestId('terminal-input');

/** Upload a text file into /home/foundy through the Files app, then return to the Terminal. */
async function uploadHomeFile(page: Page, name: string, content: string): Promise<void> {
  await launchFromDock(page, 'files');
  await page.getByTestId('files-upload-input').setInputFiles([{ name, mimeType: 'text/plain', buffer: Buffer.from(content) }]);
  await expect(page.getByTestId(`file-item-${name}`)).toBeVisible();
  await closeWindow(page, 'files');
  await input(page).click();
}

const POEM = 'delta\nalpha\ncharlie\nalpha two\necho\n';

test.describe('Terminal v1.1 – file commands', () => {
  test('copies, moves, finds and reads files with cp, mv, find, grep, head, tail and wc', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');

    // cp makes an independent copy: later edits to the source do not touch it.
    await runCommand(page, 'mkdir work');
    await runCommand(page, 'cd work');
    await runCommand(page, 'echo "alpha" > a.txt');
    await runCommand(page, 'cp a.txt b.txt');
    await expect(lastSuccess(page)).toHaveText("Copied 'a.txt'");
    await runCommand(page, 'echo "changed" > a.txt');
    await runCommand(page, 'cat b.txt');
    await expect(lastOutput(page)).toHaveText('alpha');

    // Copying onto an existing name is refused and leaves the original alone.
    await runCommand(page, 'cp a.txt b.txt');
    await expect(lastError(page)).toContainText("cp: cannot copy 'a.txt'");
    await runCommand(page, 'cat b.txt');
    await expect(lastOutput(page)).toHaveText('alpha');

    // Folders need -r; without it cp explains itself instead of failing silently.
    await runCommand(page, 'mkdir sub');
    await runCommand(page, 'echo "inside" > sub/inner.txt');
    await runCommand(page, 'cp sub sub2');
    await expect(lastError(page)).toContainText("cp: -r not specified; omitting directory 'sub'");
    await runCommand(page, 'cp -r sub clone');
    await expect(lastSuccess(page)).toHaveText("Copied 'sub'");
    await runCommand(page, 'echo "edited" > clone/inner.txt');
    await runCommand(page, 'cat sub/inner.txt');
    await expect(lastOutput(page)).toHaveText('inside');
    await runCommand(page, 'cat clone/inner.txt');
    await expect(lastOutput(page)).toHaveText('edited');

    // mv renames and moves; the old name is gone.
    await runCommand(page, 'mv a.txt renamed.txt');
    await expect(lastSuccess(page)).toHaveText("Moved 'a.txt'");
    await runCommand(page, 'ls');
    await expect(lastOutput(page)).toContainText('renamed.txt');
    await expect(lastOutput(page)).not.toContainText('a.txt');
    await runCommand(page, 'cat renamed.txt');
    await expect(lastOutput(page)).toHaveText('changed');
    await runCommand(page, 'mv renamed.txt clone/');
    await runCommand(page, 'ls clone');
    await expect(lastOutput(page)).toContainText('renamed.txt');
    await runCommand(page, 'cat clone/renamed.txt');
    await expect(lastOutput(page)).toHaveText('changed');
    await runCommand(page, 'mv nothing.txt here.txt');
    await expect(lastError(page)).toHaveText("mv: cannot stat 'nothing.txt': No such file or directory");

    // find walks from the starting folder and filters names by pattern.
    await runCommand(page, 'cd ~');
    await runCommand(page, 'touch top.txt');
    await runCommand(page, 'touch work/notes.md');
    await runCommand(page, 'find . -name "*.txt"');
    await expect(lastOutput(page)).toContainText('/home/foundy/top.txt');
    await expect(lastOutput(page)).toContainText('/home/foundy/work/clone/renamed.txt');
    await expect(lastOutput(page)).not.toContainText('notes.md');
    await runCommand(page, 'find Documents');
    await expect(lastOutput(page)).toContainText('/home/foundy/Documents');
    await expect(lastOutput(page)).not.toContainText('/home/foundy/top.txt');
    await runCommand(page, 'find nowhere');
    await expect(lastError(page)).toContainText('No such file or directory');

    // grep, head, tail and wc work on a multi-line file uploaded through Files.
    await uploadHomeFile(page, 'poem.txt', POEM);
    await expect(prompt(page)).toHaveText('foundy@foundyos ~ $');
    await runCommand(page, 'grep alpha poem.txt');
    expect((await outputLines(page).allTextContents()).slice(-2)).toEqual(['alpha', 'alpha two']);
    await runCommand(page, 'grep -n alpha poem.txt');
    expect((await outputLines(page).allTextContents()).slice(-2)).toEqual(['2:alpha', '4:alpha two']);
    await runCommand(page, 'grep -i ALPHA poem.txt');
    expect((await outputLines(page).allTextContents()).slice(-2)).toEqual(['alpha', 'alpha two']);
    await runCommand(page, 'grep -n alpha poem.txt Documents/Ideas.txt');
    await expect(lastOutput(page)).toHaveText('poem.txt:4:alpha two');
    await runCommand(page, 'grep "a.p" poem.txt');
    expect((await outputLines(page).allTextContents()).slice(-1)).toEqual(['alpha two']);
    const linesBeforeMiss = await outputLines(page).count();
    await runCommand(page, 'grep zzz poem.txt');
    // No matches prints nothing at all, and no error either.
    await expect(page.locator('.terminal__line--command').last()).toContainText('grep zzz poem.txt');
    expect(await outputLines(page).count()).toBe(linesBeforeMiss);

    // head and tail emit their selected lines as one multi-line block.
    await runCommand(page, 'head -n 2 poem.txt');
    await expect(lastOutput(page)).toHaveText('delta alpha');
    await runCommand(page, 'tail -n 1 poem.txt');
    await expect(lastOutput(page)).toHaveText('echo');
    await runCommand(page, 'head -1 poem.txt');
    await expect(lastOutput(page)).toHaveText('delta');
    await runCommand(page, 'tail -2 poem.txt');
    await expect(lastOutput(page)).toHaveText('alpha two echo');
    await runCommand(page, 'head missing.txt');
    await expect(lastError(page)).toContainText('missing.txt');

    // wc counts lines, words and bytes: 5 lines, 6 words, 35 bytes including newlines.
    await runCommand(page, 'wc -l poem.txt');
    await expect(lastOutput(page)).toHaveText('5 poem.txt');
    await runCommand(page, 'wc -w poem.txt');
    await expect(lastOutput(page)).toHaveText('6 poem.txt');
    await runCommand(page, 'wc -c poem.txt');
    await expect(lastOutput(page)).toHaveText(`${Buffer.byteLength(POEM)} poem.txt`);
    await runCommand(page, 'wc');
    await expect(lastError(page)).toContainText('wc');
  });
});

test.describe('Terminal v1.1 – pipelines', () => {
  test('pipes stdout between commands and stops with a clear error when a stage fails', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    await uploadHomeFile(page, 'list.txt', POEM);

    await runCommand(page, 'cat list.txt | grep alpha | wc -l');
    await expect(lastOutput(page)).toHaveText('2');
    await runCommand(page, 'cat list.txt | grep alpha | head -n 1');
    await expect(lastOutput(page)).toHaveText('alpha');
    await runCommand(page, 'cat list.txt | tail -n 2');
    await expect(lastOutput(page)).toHaveText('alpha two echo');
    await runCommand(page, 'cat list.txt | wc -w');
    await expect(lastOutput(page)).toHaveText('6');

    // A trailing or leading pipe is a syntax error, not a crash.
    await runCommand(page, 'echo hi |');
    await expect(lastError(page)).toContainText("syntax error near unexpected token '|'");
    await runCommand(page, '| wc -l');
    await expect(lastError(page)).toContainText("syntax error near unexpected token '|'");

    // An error in an earlier stage stops the pipeline and is reported as an error.
    await runCommand(page, 'cat missing.txt | wc -l');
    await expect(lastError(page)).toContainText('missing.txt');
    const errorCount = await page.locator('.terminal__line--error').count();
    await runCommand(page, 'echo still alive');
    await expect(lastOutput(page)).toHaveText('still alive');
    await expect(page.locator('.terminal__line--error')).toHaveCount(errorCount);
  });
});

test.describe('Terminal v1.1 – aliases and environment', () => {
  test('defines, expands, lists and removes aliases, and aliases reset when the window is reopened', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');

    await runCommand(page, 'alias');
    await expect(lastOutput(page)).toHaveText('No aliases defined.');

    await runCommand(page, "alias ll='ls -l'");
    await runCommand(page, 'alias');
    await expect(lastOutput(page)).toHaveText("ll='ls -l'");

    // Using the alias runs the underlying command.
    await runCommand(page, 'll');
    await expect(lastOutput(page)).toContainText('Documents');

    await runCommand(page, 'alias greet="echo hello"');
    await runCommand(page, 'greet world');
    await expect(lastOutput(page)).toHaveText('hello world');

    await runCommand(page, 'unalias greet');
    await runCommand(page, 'alias');
    await expect(lastOutput(page)).toHaveText("ll='ls -l'");
    await runCommand(page, 'greet again');
    await expect(lastError(page)).toContainText('command not found: greet');
    await runCommand(page, 'unalias nope');
    await expect(lastError(page)).toHaveText('unalias: nope: not found');

    // An alias pointing at a missing command reports that clearly instead of hanging.
    await runCommand(page, 'alias broken="missing-cmd arg"');
    await runCommand(page, 'broken');
    await expect(lastError(page)).toContainText('command not found: missing-cmd');

    // Aliases live in the running window's session only: reopening starts clean.
    await closeWindow(page, 'terminal');
    await launchFromDock(page, 'terminal');
    await runCommand(page, 'alias');
    await expect(lastOutput(page)).toHaveText('No aliases defined.');
  });

  test('exports variables, expands them in later commands and lists the environment', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');

    await runCommand(page, 'export PROJECT=Wavecrest');
    await runCommand(page, 'mkdir $PROJECT');
    await runCommand(page, 'cd $PROJECT');
    await expect(prompt(page)).toHaveText('foundy@foundyos ~/Wavecrest $');
    await runCommand(page, 'pwd');
    await expect(lastOutput(page)).toHaveText('/home/foundy/Wavecrest');
    await runCommand(page, 'echo "Hello $PROJECT!"');
    await expect(lastOutput(page)).toHaveText('Hello Wavecrest!');

    // env lists the built-ins and the exported variable; plain `export` does the same.
    await runCommand(page, 'env');
    const envText = await output(page).textContent();
    expect(envText).toContain('PROJECT=Wavecrest');
    expect(envText).toContain('HOME=/home/foundy');
    expect(envText).toContain('USER=foundy');
    const envLineCount = await outputLines(page).count();
    await runCommand(page, 'export');
    expect(await outputLines(page).count()).toBeGreaterThan(envLineCount);

    // Invalid identifiers are rejected; unknown variables expand to nothing.
    await runCommand(page, 'export 1BAD=x');
    await expect(lastError(page)).toHaveText("export: '1BAD': not a valid identifier");
    await runCommand(page, 'echo "[$NOPE]"');
    await expect(lastOutput(page)).toHaveText('[]');
    await runCommand(page, 'export A=one');
    await runCommand(page, 'export B=$A-two');
    await runCommand(page, 'echo $B');
    await expect(lastOutput(page)).toHaveText('one-two');

    // Variables, like aliases, belong to the window session.
    await closeWindow(page, 'terminal');
    await launchFromDock(page, 'terminal');
    await runCommand(page, 'echo "[$PROJECT]"');
    await expect(lastOutput(page)).toHaveText('[]');
  });
});

test.describe('Terminal v1.1 – history and completion', () => {
  test('history lists numbered commands and history -c clears it', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');

    await runCommand(page, 'history');
    await expect(lastOutput(page)).toHaveText('No commands in history.');

    await runCommand(page, 'pwd');
    await runCommand(page, 'whoami');
    await runCommand(page, 'history');
    // The first `history` call is itself command 1, so pwd and whoami are numbered 2 and 3.
    expect((await outputLines(page).allTextContents()).slice(-3)).toEqual(['   1  history', '   2  pwd', '   3  whoami']);

    await runCommand(page, 'history -c');
    await runCommand(page, 'history');
    await expect(lastOutput(page)).toHaveText('No commands in history.');
  });

  test('Tab completes commands, paths and exported variable names', async ({ page }) => {
    await gotoDesktop(page);
    await launchFromDock(page, 'terminal');
    const field = input(page);

    // Unique command prefix → completes with a trailing space.
    await field.fill('gr');
    await field.press('Tab');
    await expect(field).toHaveValue('grep ');
    await field.fill('al');
    await field.press('Tab');
    await expect(field).toHaveValue('alias ');
    await field.fill('un');
    await field.press('Tab');
    await expect(field).toHaveValue('unalias ');
    await field.fill('');

    // Ambiguous prefix → completes the shared prefix and lists all matches.
    await field.fill('cd Do');
    await field.press('Tab');
    await expect(field).toHaveValue('cd Do');
    await expect(output(page)).toContainText('Documents/   Downloads/');

    // A unique folder completes with its slash; Enter then changes directory.
    await field.fill('cd Doc');
    await field.press('Tab');
    await expect(field).toHaveValue('cd Documents/');
    await field.press('Enter');
    await expect(prompt(page)).toHaveText('foundy@foundyos ~/Documents $');

    // Exported names complete after `export`, and aliases are offered as commands.
    await runCommand(page, 'cd ~');
    await runCommand(page, 'export PROJECT=Wavecrest');
    await field.fill('alias ll="ls -l"');
    await field.press('Enter');
    await field.fill('export PR');
    await field.press('Tab');
    await expect(field).toHaveValue('export PROJECT ');
    // A prefix shared by a command and an alias completes the shared prefix and lists both.
    await field.fill('l');
    await field.press('Tab');
    await expect(field).toHaveValue('l');
    await expect(output(page)).toContainText('ls   ll');
    await field.fill('');

    // Plain arguments have no completions, so Tab leaves the line untouched.
    await field.fill('echo hi');
    await field.press('Tab');
    await expect(field).toHaveValue('echo hi');
  });
});
