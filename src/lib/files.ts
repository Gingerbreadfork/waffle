import { isTauri, invoke, convertFileSrc } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readFile as readBytes, writeTextFile, writeFile as writeBytes, watch, exists, mkdir, copyFile } from '@tauri-apps/plugin-fs';
import { openUrl, openPath, revealItemInDir } from '@tauri-apps/plugin-opener';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';

export const native = isTauri();

export type Eol = '\n' | '\r\n';

// A file's text with its line endings made LF, and what is needed to write it back the same way.
export interface DiskText {
  text: string;
  eol: Eol;
  bom: boolean;
}

export interface OpenedFile extends DiskText {
  path?: string;
  name: string;
}

export class NotTextError extends Error {}

export function decodeText(bytes: Uint8Array): DiskText {
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  let raw: string;
  try {
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bom ? bytes.subarray(3) : bytes);
  } catch {
    throw new NotTextError("isn't UTF-8 text");
  }
  // Text never holds a NUL character, but images and other binary files do.
  if (raw.includes('\0')) throw new NotTextError("isn't a text file");
  const crlf = raw.match(/\r\n/g)?.length ?? 0;
  const lf = (raw.match(/\n/g)?.length ?? 0) - crlf;
  return { text: crlf ? raw.replace(/\r\n/g, '\n') : raw, eol: crlf > lf ? '\r\n' : '\n', bom };
}

export function encodeText(text: string, eol: Eol = '\n', bom = false): string {
  return (bom ? '\uFEFF' : '') + (eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text);
}

const markdownFilters = [{ name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'txt'] }];
const htmlFilters = [{ name: 'HTML', extensions: ['html'] }];

export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown|mdown|txt)$/i.test(path);
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

export function dirName(path: string): string {
  return path.replace(/[\\/][^\\/]*$/, '') || '/';
}

// The folder a file is in, cut to its last two parts so it fits beside the name.
export function shortDir(path: string): string {
  const dir = dirName(path);
  const parts = dir.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return dir;
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return '…' + sep + parts.slice(-2).join(sep);
}

export function joinPath(dir: string, name: string): string {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.replace(/[\\/]$/, '') + sep + name;
}

export function isImagePath(path: string): boolean {
  return /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(path);
}

// Saves an image into `folder` under `name`, or a numbered variant of it so nothing is
// overwritten, and returns the name it got. `source` is the image's bytes or a file to copy.
export async function saveImage(folder: string, name: string, source: Uint8Array | string): Promise<string> {
  await mkdir(folder, { recursive: true });
  const candidate = await freeName(folder, name);
  const target = joinPath(folder, candidate);
  if (typeof source === 'string') await copyFile(source, target);
  else await writeBytes(target, source);
  return candidate;
}

export interface LocalTarget {
  path: string;
  fragment: string;
}

// Resolves a link or image source to a path on disk, relative to the document's folder.
// Returns null for web and other URLs, and for a relative path without a folder to start from.
export function resolveLocal(src: string, docPath?: string): LocalTarget | null {
  // Markdown arrives percent-encoded, with a Windows path's backslashes as %5C.
  const windowsPath = /^[a-zA-Z]:([\\/]|%5c)/i.test(src);
  if (!windowsPath && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(src) && !/^file:/i.test(src)) return null;
  if (!docPath && !windowsPath && !/^(file:|\/)/i.test(src)) return null;
  try {
    const base = 'file://' + toUrlPath(docPath ?? '/');
    const url = new URL(windowsPath ? 'file:///' + src.replace(/\\|%5c/gi, '/') : src, base);
    let path = decodeURIComponent(url.pathname);
    if (/^\/[a-zA-Z]:\//.test(path)) path = path.slice(1);
    return { path, fragment: decodeURIComponent(url.hash.slice(1)) };
  } catch {
    return null;
  }
}

// Points a local image at the asset protocol. Web and data URLs pass through.
export function localImageSrc(src: string, docPath: string): string {
  const target = resolveLocal(src, docPath);
  return target ? convertFileSrc(target.path) : src;
}

function toUrlPath(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/');
  return parts.startsWith('/') ? parts : '/' + parts;
}

export function fileNameFor(title: string, ext = 'md'): string {
  const base = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'untitled'}.${ext}`;
}

// Paths picked in the desktop dialog, or files picked in a browser.
export async function pickFiles(): Promise<string[] | File[]> {
  if (native) {
    return (await open({ multiple: true, directory: false, filters: markdownFilters, title: 'Open Markdown files' })) ?? [];
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.md,.markdown,.mdown,.txt,text/markdown,text/plain';
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function pickFolder(title: string): Promise<string | null> {
  if (!native) return null;
  return open({ directory: true, multiple: false, title });
}

// A name in `folder` that no file has yet, numbering it if needed.
export async function freeName(folder: string, name: string, taken: Set<string> = new Set()): Promise<string> {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let n = 1; taken.has(candidate) || (await exists(joinPath(folder, candidate))); n++) candidate = `${stem}-${n}${ext}`;
  taken.add(candidate);
  return candidate;
}

// Files the desktop asked Waffle to open, at launch or from a later launch.
export async function takeOpenedFiles(): Promise<string[]> {
  return native ? invoke<string[]>('take_opened_files') : [];
}

export function onOpenedFiles(handler: () => void): Promise<UnlistenFn> {
  return listen('opened-files', handler);
}

export async function readFile(path: string): Promise<DiskText> {
  return decodeText(await readBytes(path));
}

export async function fileExists(path: string): Promise<boolean> {
  return native ? exists(path) : true;
}

export function writeFile(path: string, text: string): Promise<void> {
  return writeTextFile(path, text);
}

// Calls `onChange` when the file at `path` changes. The folder is watched rather than the
// file, because many programs save by writing a new file and renaming it over the old one.
export async function watchFile(path: string, onChange: () => void): Promise<() => void> {
  const same = (a: string) => a.replace(/\\/g, '/') === path.replace(/\\/g, '/');
  const folder = path.replace(/[\\/][^\\/]*$/, '') || '/';
  return watch(folder, (event) => {
    if (event.paths.some(same)) onChange();
  }, { delayMs: 300 });
}

export async function saveFileDialog(suggestedName: string, kind: 'md' | 'html'): Promise<string | null> {
  if (!native) return null;
  return save({ defaultPath: suggestedName, filters: kind === 'md' ? markdownFilters : htmlFilters, title: 'Save' });
}

export function downloadText(name: string, text: string, type = 'text/markdown'): void {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function openExternal(url: string): Promise<void> {
  if (native) await openUrl(url);
  else window.open(url, '_blank', 'noopener');
}

// Opens a file that isn't Markdown in the app the system uses for it.
export async function openLocal(path: string): Promise<void> {
  if (!native) throw new Error('Files can only be opened from the desktop app');
  await openPath(path);
}

export async function revealFile(path: string): Promise<void> {
  if (native) await revealItemInDir(path);
}

export async function copyText(text: string): Promise<void> {
  if (native) await writeText(text);
  else await navigator.clipboard.writeText(text);
}

export async function setWindowTitle(title: string): Promise<void> {
  document.title = title;
  if (native) await getCurrentWindow().setTitle(title);
}
