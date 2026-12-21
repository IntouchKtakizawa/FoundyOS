import type { AppId, FSNode } from '../types';

export const CODE_EXTENSIONS = new Set([
  'js', 'jsx', 'ts', 'tsx', 'json', 'html', 'htm', 'css', 'scss', 'py', 'sh', 'md', 'xml', 'svg', 'yml', 'yaml',
]);
export const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'avif']);
export const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus']);
export const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'ogv', 'mov', 'm4v']);
export const DOCUMENT_EXTENSIONS = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'rtf']);
export const TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'log', 'csv', 'ini', 'conf', 'toml', 'env']);

export const MIME_BY_EXTENSION: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  js: 'text/javascript',
  jsx: 'text/javascript',
  ts: 'text/typescript',
  tsx: 'text/typescript',
  json: 'application/json',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  py: 'text/x-python',
  sh: 'text/x-shellscript',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  opus: 'audio/opus',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  pdf: 'application/pdf',
  csv: 'text/csv',
};

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function mimeForName(name: string): string {
  return MIME_BY_EXTENSION[extensionOf(name)] ?? 'application/octet-stream';
}

export function extensionForMime(mime: string): string {
  const found = Object.entries(MIME_BY_EXTENSION).find(([, value]) => value === mime);
  return found?.[0] ?? 'bin';
}

export function fileCategory(node: FSNode): 'folder' | 'code' | 'image' | 'audio' | 'video' | 'document' | 'text' | 'other' {
  if (node.type === 'folder') return 'folder';
  const ext = extensionOf(node.name);
  const mime = node.mime ?? '';
  if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) return 'image';
  if (AUDIO_EXTENSIONS.has(ext) || mime.startsWith('audio/')) return 'audio';
  if (VIDEO_EXTENSIONS.has(ext) || mime.startsWith('video/')) return 'video';
  if (DOCUMENT_EXTENSIONS.has(ext) || mime === 'application/pdf') return 'document';
  if (CODE_EXTENSIONS.has(ext) && ext !== 'md' && ext !== 'svg') return 'code';
  if (TEXT_EXTENSIONS.has(ext) || mime.startsWith('text/')) return 'text';
  return 'other';
}

export function isTextEditable(node: FSNode): boolean {
  if (node.type !== 'file' || node.storage === 'idb' || node.binary) return false;
  const category = fileCategory(node);
  return ['text', 'code', 'document'].includes(category) || !extensionOf(node.name);
}

export function isImageNode(node: FSNode): boolean {
  return node.type === 'file' && fileCategory(node) === 'image';
}

export function isAudioNode(node: FSNode): boolean {
  return node.type === 'file' && fileCategory(node) === 'audio';
}

export function isVideoNode(node: FSNode): boolean {
  return node.type === 'file' && fileCategory(node) === 'video';
}

export function categoryLabel(node: FSNode): string {
  if (node.type === 'folder') return 'Folder';
  const ext = extensionOf(node.name);
  const category = fileCategory(node);
  if (category === 'image') return 'Image';
  if (category === 'audio') return 'Audio';
  if (category === 'video') return 'Video';
  if (category === 'code') return ext === 'md' ? 'Markdown' : `${ext.toUpperCase()} source`;
  if (category === 'text') return ext === 'txt' ? 'Text document' : `${ext.toUpperCase()} file`;
  if (category === 'document') return `${ext.toUpperCase()} document`;
  return ext ? `${ext.toUpperCase()} file` : 'File';
}

/** Route a file to the most capable native application. */
export function appForFile(node: FSNode): AppId {
  if (node.type === 'folder') return 'files';
  const category = fileCategory(node);
  if (category === 'image') return 'photos';
  if (category === 'audio' || category === 'video') return 'media';
  if (category === 'code' && extensionOf(node.name) !== 'md') return 'code';
  return 'editor';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
