import { describe, expect, it, vi } from 'vitest';
import { appBus } from '../src/lib/bus';
import {
  appForFile,
  categoryLabel,
  extensionForMime,
  extensionOf,
  fileCategory,
  formatBytes,
  formatTime,
  isAudioNode,
  isImageNode,
  isTextEditable,
  isVideoNode,
  mimeForName,
} from '../src/lib/fileKinds';
import { codeToHtml, escapeHtml } from '../src/lib/highlight';
import { RELATIVE_SNAP_ZONES } from '../src/lib/snap';
import { SHORTCUTS } from '../src/lib/shortcuts';
import { WORKSPACES, workspaceById, workspaceIndex } from '../src/lib/workspaces';
import { crc32, createZip } from '../src/lib/zip';
import type { FSNode } from '../src/types';

function file(name: string, extra: Partial<FSNode> = {}): FSNode {
  return { id: `file-${name}`, name, type: 'file', parentId: 'user', content: '', createdAt: 1, updatedAt: 1, ...extra };
}

function folder(name: string): FSNode {
  return { id: `folder-${name}`, name, type: 'folder', parentId: 'user', content: '', createdAt: 1, updatedAt: 1 };
}

function bytes(blob: Blob): Promise<Uint8Array> {
  // jsdom's Blob has no arrayBuffer(); FileReader is the portable route there.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe('zip writer', () => {
  it('computes the standard CRC-32 check value', () => {
    const data = new TextEncoder().encode('123456789');
    expect(crc32(data)).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('writes local headers, stored bytes, central directory and end record', async () => {
    const entries = [
      { path: 'folder/hello.txt', data: new TextEncoder().encode('Hello FoundyOS') },
      { path: 'folder/empty.bin', data: new Uint8Array() },
      { path: 'folder/café.txt', data: new TextEncoder().encode('accent') },
    ];
    const blob = await createZip(entries, new Date(2026, 5, 15, 12, 30, 0));
    expect(blob.type).toBe('application/zip');
    const view = await bytes(blob);
    const dataView = new DataView(view.buffer);

    // First local file header.
    expect(dataView.getUint32(0, true)).toBe(0x04034b50);
    expect(dataView.getUint16(8, true)).toBe(0); // stored, not deflated
    expect(dataView.getUint16(6, true)).toBe(0x0800); // UTF-8 flag
    const firstNameLength = dataView.getUint16(26, true);
    const firstCrc = dataView.getUint32(14, true);
    expect(firstCrc).toBe(crc32(entries[0].data));
    expect(dataView.getUint32(18, true)).toBe(entries[0].data.length); // compressed size
    expect(dataView.getUint32(22, true)).toBe(entries[0].data.length); // uncompressed size
    const firstName = new TextDecoder().decode(view.slice(30, 30 + firstNameLength));
    expect(firstName).toBe('folder/hello.txt');
    // Stored payload follows the name verbatim.
    const payloadStart = 30 + firstNameLength;
    expect(new TextDecoder().decode(view.slice(payloadStart, payloadStart + 14))).toBe('Hello FoundyOS');

    // End of central directory: last 22 bytes with the entry count.
    const eocd = view.length - 22;
    expect(dataView.getUint32(eocd, true)).toBe(0x06054b50);
    expect(dataView.getUint16(eocd + 8, true)).toBe(3);
    expect(dataView.getUint16(eocd + 10, true)).toBe(3);
    const centralSize = dataView.getUint32(eocd + 12, true);
    const centralOffset = dataView.getUint32(eocd + 16, true);
    expect(centralOffset + centralSize).toBe(eocd);
    expect(dataView.getUint32(centralOffset, true)).toBe(0x02014b50);

    // The UTF-8 name survives byte-for-byte.
    const text = new TextDecoder().decode(view);
    expect(text).toContain('folder/café.txt');
  });

  it('produces a valid empty archive', async () => {
    const view = await bytes(await createZip([]));
    expect(view.length).toBe(22);
    const viewData = new DataView(view.buffer);
    expect(viewData.getUint32(0, true)).toBe(0x06054b50);
    expect(viewData.getUint16(10, true)).toBe(0);
  });

  it('normalises Windows separators in entry paths', async () => {
    const blob = await createZip([{ path: 'a\\b\\c.txt', data: new Uint8Array([1, 2, 3]) }]);
    const text = new TextDecoder().decode(await bytes(blob));
    expect(text).toContain('a/b/c.txt');
    expect(text).not.toContain('a\\b\\c.txt');
  });
});

describe('file kinds', () => {
  it('classifies files by extension or MIME type', () => {
    expect(fileCategory(folder('Docs'))).toBe('folder');
    expect(fileCategory(file('photo.PNG'))).toBe('image');
    expect(fileCategory(file('blob', { mime: 'image/webp' }))).toBe('image');
    expect(fileCategory(file('song.mp3'))).toBe('audio');
    expect(fileCategory(file('clip.mp4'))).toBe('video');
    expect(fileCategory(file('report.pdf'))).toBe('document');
    expect(fileCategory(file('app.ts'))).toBe('code');
    expect(fileCategory(file('readme.md'))).toBe('text'); // markdown edits in the text editor
    expect(fileCategory(file('icon.svg'))).toBe('image');
    expect(fileCategory(file('notes.txt'))).toBe('text');
    expect(fileCategory(file('mystery.bin'))).toBe('other');
    expect(fileCategory(file('plain', { mime: 'text/plain' }))).toBe('text');
  });

  it('detects media helpers', () => {
    expect(isImageNode(file('a.jpg'))).toBe(true);
    expect(isImageNode(folder('a.jpg'))).toBe(false);
    expect(isAudioNode(file('a.ogg'))).toBe(true);
    expect(isVideoNode(file('a.webm'))).toBe(true);
    expect(isVideoNode(file('a.webm', { type: 'folder' }))).toBe(false);
  });

  it('maps extensions to MIME types and back', () => {
    expect(mimeForName('photo.png')).toBe('image/png');
    expect(mimeForName('LETTER.PDF')).toBe('application/pdf');
    expect(mimeForName('unknown.xyz')).toBe('application/octet-stream');
    expect(extensionForMime('image/jpeg')).toBe('jpg');
    expect(extensionForMime('application/x-nothing')).toBe('bin');
    expect(extensionOf('archive.tar.gz')).toBe('gz');
    expect(extensionOf('noext')).toBe('');
    expect(extensionOf('.hidden')).toBe('');
  });

  it('labels categories for the UI', () => {
    expect(categoryLabel(folder('Docs'))).toBe('Folder');
    expect(categoryLabel(file('a.png'))).toBe('Image');
    expect(categoryLabel(file('a.mp3'))).toBe('Audio');
    expect(categoryLabel(file('a.mp4'))).toBe('Video');
    expect(categoryLabel(file('a.ts'))).toBe('TS source');
    expect(categoryLabel(file('a.txt'))).toBe('Text document');
    expect(categoryLabel(file('a.json'))).toBe('JSON source');
    expect(categoryLabel(file('a.yml'))).toBe('YML source');
    expect(categoryLabel(file('a.log'))).toBe('LOG file');
    expect(categoryLabel(file('a.pdf'))).toBe('PDF document');
    expect(categoryLabel(file('a.bin'))).toBe('BIN file');
    expect(categoryLabel(file('LICENSE'))).toBe('File');
  });

  it('routes files to the most capable app', () => {
    expect(appForFile(folder('Docs'))).toBe('files');
    expect(appForFile(file('a.png'))).toBe('photos');
    expect(appForFile(file('a.mp3'))).toBe('media');
    expect(appForFile(file('a.mp4'))).toBe('media');
    expect(appForFile(file('a.ts'))).toBe('code');
    expect(appForFile(file('a.md'))).toBe('editor');
    expect(appForFile(file('a.txt'))).toBe('editor');
  });

  it('only offers the text editor for editable text files', () => {
    expect(isTextEditable(file('notes.txt'))).toBe(true);
    expect(isTextEditable(file('app.ts'))).toBe(true);
    expect(isTextEditable(file('Makefile'))).toBe(true);
    expect(isTextEditable(file('photo.png'))).toBe(false);
    expect(isTextEditable(file('archive.zip'))).toBe(false);
    expect(isTextEditable(file('stored.txt', { storage: 'idb' }))).toBe(false);
    expect(isTextEditable(folder('notes.txt'))).toBe(false);
  });

  it('formats sizes and durations', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-10)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024)).toBe('10 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(formatBytes(3 * 1024 ** 3)).toBe('3.0 GB');
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(65.9)).toBe('01:05');
    expect(formatTime(3661)).toBe('1:01:01');
    expect(formatTime(-4)).toBe('00:00');
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe('00:00');
  });
});

describe('app event bus', () => {
  it('delivers typed payloads and supports unsubscribe', () => {
    appBus.clear();
    const seen: string[] = [];
    const off = appBus.on('theme:changed', (payload) => seen.push(payload.theme));
    appBus.emit('theme:changed', { theme: 'light' });
    appBus.emit('theme:changed', { theme: 'dark' });
    off();
    appBus.emit('theme:changed', { theme: 'light' });
    expect(seen).toEqual(['light', 'dark']);
  });

  it('isolates failing handlers and keeps notifying the rest', () => {
    appBus.clear();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const seen: string[] = [];
    appBus.on('fs:changed', () => {
      throw new Error('boom');
    });
    appBus.on('fs:changed', (payload) => seen.push(payload.reason));
    expect(() => appBus.emit('fs:changed', { reason: 'saved' })).not.toThrow();
    expect(seen).toEqual(['saved']);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes handlers added during an emit only after the current dispatch', () => {
    appBus.clear();
    const calls: string[] = [];
    const offSecond = appBus.on('app:opened', () => calls.push('second'));
    appBus.on('app:opened', () => {
      calls.push('first');
      offSecond();
    });
    appBus.emit('app:opened', { appId: 'notes' });
    expect(calls).toEqual(['second', 'first']);
    appBus.emit('app:opened', { appId: 'notes' });
    expect(calls).toEqual(['second', 'first', 'first']);
  });

  it('clear removes every listener', () => {
    appBus.clear();
    const handler = vi.fn();
    appBus.on('app:closed', handler);
    appBus.clear();
    appBus.emit('app:closed', { appId: 'notes' });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('workspaces, snap zones and shortcuts', () => {
  it('defines four ordered workspaces with a safe fallback', () => {
    expect(WORKSPACES.map((item) => item.id)).toEqual(['workspace-1', 'workspace-2', 'workspace-3', 'workspace-4']);
    expect(workspaceIndex('workspace-3')).toBe(3);
    expect(workspaceById('workspace-4').name).toBe('Workspace 4');
    expect(workspaceById('missing' as never).id).toBe('workspace-1');
  });

  it('keeps every snap zone inside the work area', () => {
    for (const [zone, rect] of Object.entries(RELATIVE_SNAP_ZONES)) {
      expect(rect.x, zone).toBeGreaterThanOrEqual(0);
      expect(rect.y, zone).toBeGreaterThanOrEqual(0);
      expect(rect.width, zone).toBeGreaterThan(0);
      expect(rect.height, zone).toBeGreaterThan(0);
      expect(rect.x + rect.width, zone).toBeLessThanOrEqual(1.0001);
      expect(rect.y + rect.height, zone).toBeLessThanOrEqual(1.0001);
    }
    expect(RELATIVE_SNAP_ZONES.left.width + RELATIVE_SNAP_ZONES.right.width).toBeCloseTo(1);
    expect(RELATIVE_SNAP_ZONES.top).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(RELATIVE_SNAP_ZONES['bottom-right']).toEqual({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 });
  });

  it('lists each keyboard shortcut once, grouped sensibly', () => {
    const keys = SHORTCUTS.map((item) => item.keys);
    expect(new Set(keys).size).toBe(keys.length);
    for (const shortcut of SHORTCUTS) {
      expect(['Desktop', 'Windows', 'Apps']).toContain(shortcut.group);
      expect(shortcut.action.length).toBeGreaterThan(5);
    }
    const text = SHORTCUTS.map((item) => `${item.keys} ${item.action}`).join('\n');
    for (const expected of ['Alt + Tab', 'workspace', 'fullscreen', 'Lock the desktop']) {
      expect(text).toContain(expected);
    }
  });
});

describe('syntax highlighter', () => {
  it('escapes HTML-sensitive characters', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">&')).toBe('&lt;img src=x onerror="alert(1)"&gt;&amp;');
  });

  it('highlights keywords, strings, numbers, comments and types', () => {
    const html = codeToHtml('const answer = "forty-two"; // the answer\nreturn 42;', 'main.ts');
    expect(html).toContain('<span class="tok-keyword">const</span>');
    expect(html).toContain('<span class="tok-string">"forty-two"</span>');
    expect(html).toContain('<span class="tok-comment">// the answer</span>');
    expect(html).toContain('<span class="tok-number">42</span>');
    expect(html).toContain('<span class="tok-keyword">return</span>');
  });

  it('uses hash comments for Python files', () => {
    const py = codeToHtml('def greet():\n    # say hi\n    return "hi"', 'app.py');
    expect(py).toContain('<span class="tok-keyword">def</span>');
    expect(py).toContain('<span class="tok-comment"># say hi</span>');
    const ts = codeToHtml('const x = 1; # not a comment here', 'main.ts');
    expect(ts).not.toContain('tok-comment');
    expect(ts).toContain('<span class="tok-number">1</span>');
  });

  it('never emits unescaped markup from source text', () => {
    const html = codeToHtml('const evil = "</span><script>alert(1)</script>";', 'evil.ts');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('</span><script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('treats Markdown headings as keywords and keeps line structure', () => {
    const md = codeToHtml('# Title\n\nSome **bold** text', 'readme.md');
    expect(md).toContain('<span class="tok-keyword">#</span>');
    expect(md.split('\n')).toHaveLength(3);
    expect(codeToHtml('', 'empty.ts')).toBe('');
  });
});
