import { createContext, tick } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { confirm, message } from '@tauri-apps/plugin-dialog';
import type { WaffleDoc } from './types';
import { openLibrary, type Library } from './library';
import * as files from './files';
import {
  deriveTitle,
  snippet,
  docStats,
  renderMarkdown,
  needsMoreLanguages,
  loadAllLanguages,
  needsMath,
  loadMath,
  outline,
  type TocEntry,
} from './markdown';
import { drawDiagrams } from './diagrams';
import { exportPage } from './export';
import { settings, storedTheme, systemTheme, saveTheme, type Theme } from './settings';
import { toasts } from './toasts.svelte';
import type { EditorApi, Anchor } from './editor';
import { fetchUpdate, applyUpdate, type Update } from './updates';
import welcome from './welcome.md?raw';

export type Mode = 'read' | 'write';

export interface ReaderApi {
  anchor(): Anchor | null;
  scrollToLine(line: number, offset: number, highlight?: boolean): void;
  scrollToId(id: string): void;
  getScrollTop(): number;
  setScrollTop(top: number): void;
  focus(): void;
  find(): void;
  findNext(by: 1 | -1): void;
}

// The top bar's height, from --bar-h, which the rooms scroll their text below.
export const BAR_INSET = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h')) || 52;

const UPDATE_DELAY = 10_000;
const UPDATE_INTERVAL = 6 * 60 * 60 * 1000;

export type PageWidth = 'narrow' | 'medium' | 'wide';

// Widths of the text column in rem, shared by both rooms.
export const PAGE_WIDTHS: { id: PageWidth; label: string; rem: number }[] = [
  { id: 'narrow', label: 'Narrow', rem: 36 },
  { id: 'medium', label: 'Medium', rem: 42 },
  { id: 'wide', label: 'Wide', rem: 52 },
];

// Steps for the size of the text in both rooms, as a factor of the designed size.
export const TEXT_SCALES = [0.85, 0.92, 1, 1.08, 1.17, 1.27, 1.38, 1.5];

export class Workspace {
  docs = $state<WaffleDoc[]>([]);
  current = $state<WaffleDoc | null>(null);
  mode = $state<Mode>('read');
  theme = $state<Theme>('light');
  // Whether the theme was picked or follows the system.
  themeChoice = $state<Theme | 'system'>('system');
  focus = $state(false);
  spellcheck = $state(true);
  pageWidth = $state<PageWidth>('medium');
  textScale = $state(1);
  showContents = $state(true);
  shelfOpen = $state(false);
  menuOpen = $state(false);
  findOpen = $state(false);
  outlineOpen = $state(false);
  settingsOpen = $state(false);
  shortcutsOpen = $state(false);
  // The reading room slides its bar away while the page scrolls down.
  barHidden = $state(false);
  // Focus mode fades the bar and the strip while typing.
  chromeQuiet = $state(false);
  dropping = $state(false);
  dropLabel = $state('Drop to open');
  saving = $state(false);
  // Set when edits could not be stored in the library, so nothing claims they were saved.
  storageFailed = $state(false);
  ready = $state(false);
  stats = $state({ words: 0, minutes: 0 });
  // Words in the editor's selection, or 0 when nothing is selected.
  selectedWords = $state(0);
  readSource = $state('');
  progress = $state(0);
  updateVersion = $state<string | null>(null);
  // Files opened or saved lately, newest first, kept even after leaving the list.
  recentFiles = $state<string[]>([]);
  // Paths of file-backed documents whose file couldn't be found when last checked.
  missingFiles = new SvelteSet<string>();

  // The column grows with the text so a line keeps about the same number of characters.
  measureRem = $derived((PAGE_WIDTHS.find((w) => w.id === this.pageWidth)?.rem ?? 42) * this.textScale);
  sortedDocs = $derived([...this.docs].sort((a, b) => b.updatedAt - a.updatedAt));
  dirty = $derived(!!this.current?.path && this.current.content !== this.current.diskContent);
  saveLabel = $derived.by(() => {
    const doc = this.current;
    if (!doc) return '';
    if (this.storageFailed) return 'Not saved';
    if (doc.path) return this.dirty ? `Edited, ${this.isMac ? '⌘S' : 'Ctrl+S'} to save` : `Saved to ${doc.fileName}`;
    return this.saving ? 'Saving to Waffle…' : 'Kept in Waffle';
  });

  readonly isMac = /Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform ?? navigator.userAgent);
  readonly modKey = this.isMac ? '⌘' : 'Ctrl';
  readonly native = files.native;

  reader: ReaderApi | null = null;
  editor: EditorApi | null = null;

  private library: Library | null = null;
  private readStale = false;
  private persistTimer: ReturnType<typeof setTimeout> | undefined;
  private editTimer: ReturnType<typeof setTimeout> | undefined;
  private editPending = false;
  private pendingPersist: WaffleDoc | null = null;
  private update: Update | null = null;
  private watchedPath: string | null = null;
  private unwatch: (() => void) | null = null;

  async init(): Promise<void> {
    this.themeChoice = storedTheme() ?? 'system';
    this.applyTheme(storedTheme() ?? systemTheme(), false);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      if (this.themeChoice === 'system') this.applyTheme(e.matches ? 'dark' : 'light', false);
    });
    this.focus = settings.get('focus', false);
    this.spellcheck = settings.get('spellcheck', true);
    // The full-window width was retired; it maps to the widest column.
    const width = settings.get<string>('pageWidth', 'medium').replace('full', 'wide');
    if (PAGE_WIDTHS.some((w) => w.id === width)) this.pageWidth = width as PageWidth;
    const scale = settings.get('textScale', 1);
    if (TEXT_SCALES.includes(scale)) this.applyTextScale(scale);
    this.recentFiles = settings.get<string[]>('recentFiles', []);
    // Contents once had a second switch; having turned that off now means folded.
    this.showContents = settings.get('contents', true) && settings.get('contentsEnabled', true);

    try {
      this.library = await openLibrary();
      const listing = await this.library.list();
      let docs = listing.docs;
      if (listing.damaged.length) {
        const which = listing.damaged.length === 1 ? 'A document' : `${listing.damaged.length} documents`;
        toasts.error(`${which} couldn't be read and ${listing.damaged.length === 1 ? 'was' : 'were'} set aside in ${listing.damagedDir}`);
      }
      // Empty notes left from earlier sessions, except the one that was open.
      const lastId = settings.get<string | null>('lastDoc', null);
      for (const doc of docs.filter((d) => this.isBlank(d) && d.id !== lastId)) void this.library.remove(doc.id);
      docs = docs.filter((d) => !this.isBlank(d) || d.id === lastId);
      if (docs.length === 0 && !listing.damaged.length) {
        const doc = this.makeDoc(welcome);
        docs = [doc];
        await this.library.put(doc);
      }
      this.docs = docs;
      await this.openHandedFiles();
      if (!this.current) {
        const first = this.sortedDocs.find((d) => d.id === lastId) ?? this.sortedDocs[0];
        if (first) await this.openDoc(first.id);
        else await this.newDoc();
      }
    } catch (err) {
      console.error(err);
      toasts.error("Couldn't load your documents. Changes won't be kept until you save them to a file.");
      if (!this.library) this.storageFailed = true;
      if (!this.current) await this.newDoc();
    } finally {
      this.ready = true;
    }
    // The window starts hidden so it never opens on an unthemed frame.
    if (this.native) requestAnimationFrame(() => void getCurrentWindow().show());

    if (this.native) {
      void this.attachNative();
      setTimeout(() => void this.watchForUpdates(), UPDATE_DELAY);
    }
    window.addEventListener('pagehide', () => void this.flushPersist());
  }

  private async attachNative(): Promise<void> {
    await files.onOpenedFiles(() => void this.openHandedFiles());
    // Catches files handed over while the listener was being set up.
    void this.openHandedFiles();
    window.addEventListener('focus', () => void this.checkCurrentFile());
    await getCurrentWebview().onDragDropEvent((event) => {
      const payload = event.payload;
      if (payload.type === 'enter') {
        const images = this.mode === 'write' && payload.paths.some(files.isImagePath);
        this.dropLabel = images ? 'Drop to add' : 'Drop to open';
        this.dropping = true;
      } else if (payload.type === 'over') this.dropping = true;
      else if (payload.type === 'leave') this.dropping = false;
      else if (payload.type === 'drop') {
        this.dropping = false;
        const images = payload.paths.filter(files.isImagePath);
        if (this.mode === 'write' && images.length) {
          const at = { x: payload.position.x / devicePixelRatio, y: payload.position.y / devicePixelRatio };
          void this.addImages(images.map((path) => ({ name: files.baseName(path), source: path })), at);
        } else {
          void this.openDropped(payload.paths);
        }
      }
    });
    await getCurrentWindow().onCloseRequested(async (event) => {
      await this.flushPersist();
      const unsaved = this.unsavedFiles();
      if (!unsaved.length) return;
      const names = unsaved.map((d) => d.fileName).join(', ');
      const what = unsaved.length === 1 ? names : `${unsaved.length} files (${names})`;
      const buttons = { yes: 'Save and close', no: 'Close anyway', cancel: 'Keep editing' };
      const choice = await message(`Your changes to ${what} haven't been saved to disk.`, {
        title: 'Unsaved changes',
        kind: 'warning',
        buttons,
      });
      if (choice === buttons.no) return;
      if (choice === buttons.yes && (await this.saveFiles(unsaved))) return;
      event.preventDefault();
    });
  }

  // Updates

  // Looks for a newer release now and every few hours, downloads it quietly,
  // and then offers a restart.
  private async watchForUpdates(): Promise<void> {
    try {
      this.update = await fetchUpdate();
    } catch (err) {
      console.warn(err);
    }
    if (!this.update) {
      setTimeout(() => void this.watchForUpdates(), UPDATE_INTERVAL);
      return;
    }
    this.updateVersion = this.update.version;
    toasts.show(`Waffle ${this.update.version} is ready`, { action: { label: 'Restart', run: () => void this.installUpdate() } });
  }

  async installUpdate(): Promise<void> {
    if (!this.update) return;
    await this.flushPersist();
    try {
      await applyUpdate(this.update);
    } catch (err) {
      console.error(err);
      toasts.error("Couldn't install the update");
    }
  }

  // Documents

  private makeDoc(content: string, extra: Partial<WaffleDoc> = {}): WaffleDoc {
    const now = Date.now();
    const title = deriveTitle(content);
    return { id: crypto.randomUUID(), title, snippet: snippet(content, title), content, createdAt: now, updatedAt: now, ...extra };
  }

  // `keepShelf` leaves the documents drawer as it is, and the focus with it.
  async openDoc(id: string, opts: { mode?: Mode; keepShelf?: boolean } = {}): Promise<void> {
    const doc = this.docs.find((d) => d.id === id);
    if (!doc) return;
    this.syncEditor();
    const previous = this.current;
    if (previous && previous !== doc) {
      const readTop = this.reader?.getScrollTop() ?? previous.readTop;
      const cursor = this.editor?.cursor() ?? previous.cursor;
      const moved = readTop !== previous.readTop || cursor !== previous.cursor;
      previous.readTop = readTop;
      previous.cursor = cursor;
      const pending = this.pendingPersist;
      await this.flushPersist();
      if (moved && pending !== previous) void this.persist(previous);
    }

    if (doc.path && this.native) await this.refreshFromDisk(doc);

    this.current = doc;
    if (previous && previous !== doc && this.isBlank(previous)) void this.discard(previous);
    this.readSource = doc.content;
    this.readStale = false;
    this.stats = docStats(doc.content);
    this.saving = false;
    this.editor?.setContent(doc.content, doc.cursor);
    // Moving between documents keeps the room you were in; an empty one opens for writing.
    this.mode = opts.mode ?? (!doc.content.trim() ? 'write' : previous ? this.mode : 'read');
    if (!opts.keepShelf) this.shelfOpen = false;
    settings.set('lastDoc', id);
    void files.setWindowTitle(`${doc.title} – Waffle`);
    void this.watchCurrent();

    await tick();
    if (this.mode === 'read') this.reader?.setScrollTop(doc.readTop ?? 0);
    if (this.shelfOpen) return;
    if (this.mode === 'read') this.reader?.focus();
    else this.editor?.focus();
  }

  // Returns true when the document took new text from its file.
  private async refreshFromDisk(doc: WaffleDoc): Promise<boolean> {
    try {
      const disk = await files.readFile(doc.path!);
      this.missingFiles.delete(doc.path!);
      return this.takeDiskText(doc, disk);
    } catch {
      // The file may have moved; the stored copy is kept.
      if (!(await files.fileExists(doc.path!).catch(() => true))) this.missingFiles.add(doc.path!);
      return false;
    }
  }

  async checkFiles(): Promise<void> {
    for (const doc of this.docs) {
      if (!doc.path) continue;
      const found = await files.fileExists(doc.path).catch(() => true);
      if (found) this.missingFiles.delete(doc.path);
      else this.missingFiles.add(doc.path);
    }
  }

  // Picks up changes made to the open file by other programs.
  private async checkCurrentFile(): Promise<void> {
    const doc = this.current;
    if (!doc?.path || !this.native) return;
    if (!(await this.refreshFromDisk(doc)) || doc !== this.current) return;
    this.editor?.replaceContent(doc.content);
    this.editPending = false;
    this.stats = docStats(doc.content);
    if (this.mode === 'read') this.readSource = doc.content;
    else this.readStale = true;
    void this.persist(doc);
    toasts.show(`Reloaded ${doc.fileName}, which changed on disk`);
  }

  private async watchCurrent(): Promise<void> {
    const path = this.native ? (this.current?.path ?? null) : null;
    if (path === this.watchedPath) return;
    this.unwatch?.();
    this.unwatch = null;
    this.watchedPath = path;
    if (!path) return;
    try {
      const stop = await files.watchFile(path, () => void this.checkCurrentFile());
      if (this.watchedPath === path) this.unwatch = stop;
      else stop();
    } catch (err) {
      console.warn(err);
    }
  }

  // A clean document follows the file. One with unsaved changes keeps the disk
  // text they were made against, so saving can tell the file has changed since.
  private takeDiskText(doc: WaffleDoc, disk: files.DiskText): boolean {
    const { text, eol, bom } = disk;
    if (doc === this.current) this.syncEditor();
    const changed = doc.content !== text;
    if (doc.content === doc.diskContent) {
      doc.diskContent = text;
      this.applyContent(doc, text);
    } else if (!changed) {
      doc.diskContent = text;
    } else {
      return false;
    }
    doc.eol = eol;
    doc.bom = bom;
    return changed;
  }

  private applyContent(doc: WaffleDoc, text: string): void {
    doc.content = text;
    doc.title = deriveTitle(text);
    doc.snippet = snippet(text, doc.title);
  }

  // A note with nothing written in it.
  private isBlank(doc: WaffleDoc): boolean {
    return !doc.path && !doc.content.trim();
  }

  // Drops a blank note that was left behind, without a word.
  private async discard(doc: WaffleDoc): Promise<void> {
    if (this.pendingPersist === doc) {
      clearTimeout(this.persistTimer);
      this.pendingPersist = null;
    }
    const index = this.docs.indexOf(doc);
    if (index >= 0) this.docs.splice(index, 1);
    try {
      await this.library?.remove(doc.id);
    } catch (err) {
      console.error(err);
    }
  }

  async newDoc(): Promise<void> {
    const doc = this.makeDoc('');
    this.docs.push(doc);
    await this.persist(doc);
    await this.openDoc(doc.id, { mode: 'write' });
  }

  async openFile(): Promise<void> {
    let picked: string[] | File[];
    try {
      picked = await files.pickFiles();
    } catch (err) {
      console.error(err);
      toasts.error("Couldn't show the open dialog");
      return;
    }
    for (const item of picked) {
      if (typeof item === 'string') await this.openPath(item);
      else await this.openDroppedFile(item);
    }
  }

  // Dropping a mix of files opens the Markdown ones; anything else is tried only when alone.
  async openDropped(paths: string[]): Promise<void> {
    const markdown = paths.filter(files.isMarkdownPath);
    for (const path of markdown.length ? markdown : paths.slice(0, 1)) await this.openPath(path);
  }

  async openPath(path: string): Promise<void> {
    try {
      await this.adoptFile({ path, name: files.baseName(path), ...(await files.readFile(path)) });
    } catch (err) {
      console.error(err);
      const name = files.baseName(path);
      toasts.error(err instanceof files.NotTextError ? `${name} ${err.message}` : `Couldn't open ${name}`);
    }
  }

  private async openHandedFiles(): Promise<void> {
    for (const path of await files.takeOpenedFiles()) await this.openPath(path);
  }

  async openDroppedFile(file: File): Promise<void> {
    try {
      await this.adoptFile({ name: file.name, ...files.decodeText(new Uint8Array(await file.arrayBuffer())) });
    } catch (err) {
      console.error(err);
      toasts.error(err instanceof files.NotTextError ? `${file.name} ${err.message}` : `Couldn't open ${file.name}`);
    }
  }

  private remember(path: string): void {
    this.recentFiles = [path, ...this.recentFiles.filter((p) => p !== path)].slice(0, 10);
    settings.set('recentFiles', this.recentFiles);
  }

  forgetRecentFiles(): void {
    this.recentFiles = [];
    settings.set('recentFiles', []);
  }

  async revealFile(): Promise<void> {
    const path = this.current?.path;
    if (!path) return;
    try {
      await files.revealFile(path);
    } catch (err) {
      console.error(err);
      toasts.error(`Couldn't show ${files.baseName(path)} in its folder`);
    }
  }

  private async adoptFile(file: files.OpenedFile): Promise<void> {
    if (file.path) this.remember(file.path);
    const existing = file.path ? this.docs.find((d) => d.path === file.path) : undefined;
    // A file handed to Waffle opens for reading.
    const mode = file.text.trim() ? 'read' : 'write';
    if (existing) {
      this.takeDiskText(existing, file);
      await this.openDoc(existing.id, { mode });
      return;
    }
    const doc = this.makeDoc(file.text, {
      path: file.path,
      fileName: file.name,
      diskContent: file.path ? file.text : undefined,
      eol: file.eol,
      bom: file.bom,
    });
    this.docs.push(doc);
    await this.persist(doc);
    await this.openDoc(doc.id, { mode });
  }

  async save(): Promise<void> {
    this.syncEditor();
    const doc = this.current;
    if (!doc) return;
    if (!doc.path || !this.native) return this.saveAs();
    if (await this.mayOverwrite(doc, doc.path)) await this.writeDoc(doc, doc.path);
  }

  // Files whose text here differs from what is on disk.
  unsavedFiles(): WaffleDoc[] {
    return this.docs.filter((d) => this.isUnsaved(d));
  }

  isUnsaved(doc: WaffleDoc): boolean {
    return !!doc.path && doc.content !== doc.diskContent;
  }

  async saveAndRemove(id: string): Promise<void> {
    const doc = this.docs.find((d) => d.id === id);
    if (doc && (await this.saveFiles([doc]))) await this.deleteDoc(id);
  }

  private async saveFiles(docs: WaffleDoc[]): Promise<boolean> {
    this.syncEditor();
    for (const doc of docs) {
      if (!(await this.mayOverwrite(doc, doc.path!)) || !(await this.writeDoc(doc, doc.path!))) return false;
    }
    await this.flushPersist();
    return true;
  }

  // Asks before replacing a file that changed outside Waffle since it was last read or written.
  private async mayOverwrite(doc: WaffleDoc, path: string): Promise<boolean> {
    let text: string;
    try {
      ({ text } = await files.readFile(path));
    } catch {
      return true;
    }
    if (text === doc.diskContent || text === doc.content) return true;
    return confirm(`${doc.fileName} has been changed outside Waffle. Replace it with your version?`, {
      title: 'File changed on disk',
      kind: 'warning',
      okLabel: 'Replace',
      cancelLabel: 'Cancel',
    });
  }

  // Offered when something only works for a file.
  private readonly saveAsAction = { label: 'Save as a file…', run: () => void this.saveAs() };

  async saveAs(): Promise<void> {
    this.syncEditor();
    const doc = this.current;
    if (!doc) return;
    const name = files.fileNameFor(doc.title);
    if (!this.native) {
      files.downloadText(name, doc.content);
      toasts.show(`Downloaded ${name}`);
      return;
    }
    let path: string | null;
    try {
      path = await files.saveFileDialog(name, 'md');
    } catch (err) {
      console.error(err);
      toasts.error("Couldn't open the save dialog");
      return;
    }
    if (!path || !(await this.writeDoc(doc, path))) return;
    // The file now holds this document, so another entry for it becomes a note.
    for (const other of this.docs) {
      if (other === doc || other.path !== path) continue;
      other.path = other.fileName = other.diskContent = undefined;
      void this.persist(other);
    }
  }

  // Writes the document to `path` and, once that succeeds, makes it the document's file.
  private async writeDoc(doc: WaffleDoc, path: string): Promise<boolean> {
    const name = files.baseName(path);
    // Typing can continue while the file is written, so only the text sent counts as saved.
    const text = doc.content;
    try {
      await files.writeFile(path, files.encodeText(text, doc.eol, doc.bom));
    } catch (err) {
      console.error(err);
      toasts.error(`Couldn't save ${name}`);
      return false;
    }
    doc.path = path;
    doc.fileName = name;
    doc.diskContent = text;
    this.remember(path);
    this.schedulePersist(doc, 0);
    if (doc === this.current) void this.watchCurrent();
    toasts.show(`Saved ${name}`);
    return true;
  }

  // Deletes a note, or takes a file off the list, at once. The toast offers to undo it.
  async deleteDoc(id: string): Promise<void> {
    const doc = this.docs.find((d) => d.id === id);
    if (!doc) return;
    this.syncEditor();
    const openIn = this.current === doc ? this.mode : null;
    if (openIn) {
      doc.readTop = this.reader?.getScrollTop() ?? doc.readTop;
      doc.cursor = this.editor?.cursor() ?? doc.cursor;
    }
    if (this.pendingPersist?.id === id) {
      clearTimeout(this.persistTimer);
      this.pendingPersist = null;
    }
    try {
      await this.library?.remove(id);
    } catch (err) {
      console.error(err);
      toasts.error(doc.path ? `Couldn't remove ${doc.fileName} from the list` : "Couldn't delete that note");
      return;
    }
    const index = this.docs.indexOf(doc);
    if (index >= 0) this.docs.splice(index, 1);
    if (this.current === doc) {
      this.current = null;
      if (this.docs.length) await this.openDoc(this.sortedDocs[0].id, { keepShelf: true });
      else await this.newDoc();
    }
    const text = doc.path ? `Removed ${doc.fileName} from the list. The file was not touched.` : 'Note deleted';
    toasts.show(text, { action: { label: 'Undo', run: () => void this.restoreDoc(doc, openIn) } });
  }

  // Puts back a document that was removed, as it was, and reopens it if it was the open one.
  private async restoreDoc(doc: WaffleDoc, openIn: Mode | null): Promise<void> {
    if (this.docs.some((d) => d.id === doc.id)) return;
    // A file opened again since then already has its entry.
    const again = doc.path ? this.docs.find((d) => d.path === doc.path) : undefined;
    if (!again) {
      this.docs.push(doc);
      await this.persist(doc);
    }
    if (openIn) await this.openDoc((again ?? doc).id, { mode: openIn, keepShelf: true });
  }

  async exportHtml(): Promise<void> {
    this.syncEditor();
    const doc = this.current;
    if (!doc) return;
    if (needsMoreLanguages(doc.content)) await loadAllLanguages();
    if (needsMath(doc.content)) await loadMath();
    let { html } = renderMarkdown(doc.content, { bare: true });
    if (html.includes('class="diagram"')) {
      const page = new DOMParser().parseFromString(`<body>${html}`, 'text/html');
      await drawDiagrams(page.body, 'neutral');
      html = page.body.innerHTML;
    }
    const out = await exportPage(doc.title, html);
    const name = files.fileNameFor(doc.title, 'html');
    if (this.native) {
      const path = await files.saveFileDialog(name, 'html');
      if (!path) return;
      try {
        await files.writeFile(path, out);
        toasts.show(`Exported ${files.baseName(path)}`);
      } catch (err) {
        console.error(err);
        toasts.error(`Couldn't export ${files.baseName(path)}`);
      }
    } else {
      files.downloadText(name, out, 'text/html');
    }
  }

  // Puts images in an assets folder beside the current file and links them where they were dropped.
  async addImages(images: { name: string; source: Uint8Array | string }[], at?: { x: number; y: number }): Promise<void> {
    const doc = this.current;
    if (!images.length || !doc) return;
    if (!this.native) {
      toasts.show('Images can be added in the desktop app');
      return;
    }
    if (!doc.path) {
      toasts.show('Save this note as a file first, so its images have a folder to go in', { action: this.saveAsAction });
      return;
    }
    const folder = files.joinPath(files.dirName(doc.path), 'assets');
    const links: string[] = [];
    for (const image of images) {
      try {
        const name = await files.saveImage(folder, image.name, image.source);
        const alt = name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        links.push(`![${alt}](assets/${encodeURIComponent(name)})`);
      } catch (err) {
        console.error(err);
        toasts.error(`Couldn't add ${image.name}`);
      }
    }
    if (links.length) this.editor?.insertText(links.join('\n\n'), at);
  }

  async addImageFiles(images: File[], at?: { x: number; y: number }): Promise<void> {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    const named = await Promise.all(
      images.map(async (file, i) => {
        // Pasted screenshots arrive with a generic name, so they get one from the time.
        const generic = !file.name || /^image\.\w+$/.test(file.name);
        const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') ?? 'png';
        const name = generic ? `pasted-${stamp}${i ? `-${i}` : ''}.${ext}` : file.name;
        return { name, source: new Uint8Array(await file.arrayBuffer()) };
      }),
    );
    await this.addImages(named, at);
  }

  // Follows a link that isn't to the web or within the page.
  async followLink(href: string): Promise<void> {
    const doc = this.current;
    const target = this.native ? files.resolveLocal(href, doc?.path) : null;
    if (!target) {
      if (doc?.path || !this.native) toasts.error("Can't follow that link");
      else toasts.show('Links to other files work once this note is saved as a file', { action: this.saveAsAction });
      return;
    }
    if (!files.isMarkdownPath(target.path)) {
      try {
        await files.openLocal(target.path);
      } catch (err) {
        console.error(err);
        toasts.error(`Couldn't open ${files.baseName(target.path)}`);
      }
      return;
    }
    if (target.path !== doc?.path) await this.openPath(target.path);
    if (target.fragment && this.current?.path === target.path) {
      await tick();
      this.reader?.scrollToId(target.fragment);
    }
  }

  // Writes every document as a Markdown file into a chosen folder, never over an existing file.
  async exportAll(): Promise<void> {
    this.syncEditor();
    let folder: string | null;
    try {
      folder = await files.pickFolder('Export all documents to');
    } catch (err) {
      console.error(err);
      toasts.error("Couldn't show the folder dialog");
      return;
    }
    if (!folder) return;
    const taken = new Set<string>();
    let written = 0;
    for (const doc of this.sortedDocs) {
      try {
        const name = await files.freeName(folder, files.fileNameFor(doc.title), taken);
        await files.writeFile(files.joinPath(folder, name), files.encodeText(doc.content, doc.eol, doc.bom));
        written++;
      } catch (err) {
        console.error(err);
      }
    }
    const missed = this.docs.length - written;
    const done = `Exported ${written} ${written === 1 ? 'document' : 'documents'}`;
    if (missed) toasts.error(`${done}. ${missed} couldn't be written.`);
    else toasts.show(done);
  }

  async copyMarkdown(): Promise<void> {
    this.syncEditor();
    if (!this.current) return;
    try {
      await files.copyText(this.current.content);
      toasts.show('Copied Markdown');
    } catch {
      toasts.error("Couldn't copy");
    }
  }

  async copySnippet(text: string): Promise<boolean> {
    try {
      await files.copyText(text);
      return true;
    } catch {
      toasts.error("Couldn't copy");
      return false;
    }
  }

  async print(): Promise<void> {
    this.syncEditor();
    if (this.readStale && this.current) {
      this.readSource = this.current.content;
      this.readStale = false;
      await tick();
    }
    window.print();
  }

  // Editing

  // The editor's text is read back after a pause in typing rather than on every keystroke.
  onEditorChange(): void {
    if (!this.current) return;
    this.editPending = true;
    this.readStale = true;
    this.saving = true;
    clearTimeout(this.editTimer);
    const delay = (this.editor?.length() ?? 0) > 200_000 ? 600 : 120;
    this.editTimer = setTimeout(() => this.syncEditor(), delay);
  }

  // Copies pending edits into the current document. Anything that reads its text calls this first.
  syncEditor(): void {
    if (!this.editPending) return;
    this.editPending = false;
    clearTimeout(this.editTimer);
    const doc = this.current;
    const text = this.editor?.getContent();
    if (doc && text != null) this.applyEdit(doc, text);
  }

  private applyEdit(doc: WaffleDoc, text: string): void {
    if (text === doc.content) {
      this.saving = !!this.pendingPersist;
      return;
    }
    this.applyContent(doc, text);
    doc.updatedAt = Date.now();
    this.readStale = true;
    this.stats = docStats(text);
    this.schedulePersist(doc);
  }

  // Returns false when the line holds no task marker to change.
  toggleTask(line: number, checked: boolean): boolean {
    const doc = this.current;
    if (!doc) return false;
    const lines = doc.content.split('\n');
    const source = lines[line];
    if (source == null) return false;
    const next = setTaskMark(source, checked);
    if (next === null) return false;
    if (this.editor) {
      this.editor.replaceLine(line, next);
      this.syncEditor();
    } else {
      lines[line] = next;
      this.applyEdit(doc, lines.join('\n'));
    }
    this.readSource = doc.content;
    this.readStale = false;
    return true;
  }

  private schedulePersist(doc: WaffleDoc, delay = 500): void {
    clearTimeout(this.persistTimer);
    this.pendingPersist = doc;
    this.persistTimer = setTimeout(() => void this.flushPersist(), delay);
  }

  private async flushPersist(): Promise<void> {
    this.syncEditor();
    clearTimeout(this.persistTimer);
    const doc = this.pendingPersist;
    this.pendingPersist = null;
    if (doc) await this.persist(doc);
  }

  private async persist(doc: WaffleDoc): Promise<void> {
    try {
      if (!this.library) throw new Error('The library is not open');
      await this.library.put($state.snapshot(doc));
    } catch (err) {
      console.error(err);
      if (!this.storageFailed) {
        toasts.error("Couldn't keep your changes in Waffle. Save to a file to be safe.", {
          action: { label: 'Save to a file', run: () => void this.save() },
        });
      }
      this.storageFailed = true;
      return;
    }
    this.storageFailed = false;
    if (this.current === doc) {
      this.saving = false;
      void files.setWindowTitle(`${doc.title} – Waffle`);
    }
  }

  // Modes

  async setMode(mode: Mode, opts: { anchor?: Anchor; moveCursor?: boolean } = {}): Promise<void> {
    if (!this.current) return;
    if (mode === this.mode) {
      if (mode === 'write') this.editor?.focus();
      return;
    }
    if (mode === 'write') {
      const anchor = opts.anchor ?? this.reader?.anchor();
      if (anchor) this.editor?.scrollToLine(anchor.line, anchor.offset, !!opts.moveCursor);
      this.mode = 'write';
      await tick();
      this.editor?.focus();
    } else {
      this.syncEditor();
      // A document with nothing in it stays in the writing room.
      if (!this.current.content.trim()) return;
      const anchor = this.editor?.anchor();
      if (this.readStale) {
        this.readSource = this.current.content;
        this.readStale = false;
        await tick();
      }
      if (anchor) this.reader?.scrollToLine(anchor.line, anchor.offset, true);
      this.mode = 'read';
      await tick();
      this.reader?.focus();
    }
  }

  toggleMode(): void {
    void this.setMode(this.mode === 'read' ? 'write' : 'read');
  }

  // One find bar serves both rooms. The reading room renders it.
  find(): void {
    this.reader?.find();
  }

  headings(): TocEntry[] {
    this.syncEditor();
    return this.current ? outline(this.current.content) : [];
  }

  // Goes to a heading in whichever room is showing.
  async jumpTo(entry: TocEntry): Promise<void> {
    this.outlineOpen = false;
    await tick();
    if (this.mode === 'read') {
      this.reader?.scrollToId(entry.id);
      this.reader?.focus();
    } else {
      this.editor?.scrollToLine(entry.line, BAR_INSET + 24, true);
      this.editor?.focus();
    }
  }

  findNext(by: 1 | -1): void {
    this.reader?.findNext(by);
  }

  closeFind(): void {
    this.findOpen = false;
    if (this.mode === 'read') this.reader?.focus();
    else this.editor?.focus();
  }

  toggleFocus(): void {
    this.focus = !this.focus;
    if (!this.focus) this.chromeQuiet = false;
    settings.set('focus', this.focus);
  }

  toggleSpellcheck(): void {
    this.spellcheck = !this.spellcheck;
    settings.set('spellcheck', this.spellcheck);
  }

  toggleContents(): void {
    this.showContents = !this.showContents;
    settings.set('contents', this.showContents);
  }

  async setPageWidth(width: PageWidth): Promise<void> {
    if (width === this.pageWidth) return;
    await this.keepPlace(() => {
      this.pageWidth = width;
      settings.set('pageWidth', width);
    });
  }

  // One step smaller or larger, or back to the designed size for 0.
  async stepTextScale(by: -1 | 0 | 1): Promise<void> {
    const index = TEXT_SCALES.indexOf(this.textScale);
    const next = by === 0 ? 1 : TEXT_SCALES[Math.min(Math.max(index + by, 0), TEXT_SCALES.length - 1)];
    if (next === this.textScale) return;
    await this.keepPlace(() => {
      this.applyTextScale(next);
      settings.set('textScale', next);
    });
  }

  private applyTextScale(scale: number): void {
    this.textScale = scale;
    document.documentElement.style.setProperty('--text-scale', String(scale));
  }

  // The text reflows, so put the line that was at the top of the screen back there.
  private async keepPlace(change: () => void): Promise<void> {
    const anchor = this.mode === 'read' ? this.reader?.anchor() : this.editor?.anchor();
    change();
    await tick();
    this.editor?.relayout();
    if (!anchor) return;
    if (this.mode === 'read') this.reader?.scrollToLine(anchor.line, anchor.offset);
    else this.editor?.scrollToLine(anchor.line, anchor.offset, false);
  }

  // Theme

  applyTheme(theme: Theme, persist: boolean): void {
    this.theme = theme;
    document.documentElement.dataset.theme = theme;
    if (persist) {
      this.themeChoice = theme;
      saveTheme(theme);
    }
  }

  setThemeChoice(choice: Theme | 'system'): void {
    if (choice !== 'system') return this.applyTheme(choice, true);
    this.themeChoice = 'system';
    saveTheme(null);
    this.applyTheme(systemTheme(), false);
  }

  // Keyboard

  handleKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.shortcutsOpen) {
        this.shortcutsOpen = false;
        return;
      }
      if (this.outlineOpen) {
        this.outlineOpen = false;
        return;
      }
      if (this.settingsOpen) {
        this.settingsOpen = false;
        return;
      }
      if (this.menuOpen) {
        this.menuOpen = false;
        return;
      }
      if (this.shelfOpen) {
        this.shelfOpen = false;
        return;
      }
      // The editor handles Escape itself: it closes find, or returns to reading.
      if (this.findOpen && !event.defaultPrevented) this.closeFind();
      return;
    }
    if (event.key === 'F3' && this.findOpen) {
      event.preventDefault();
      this.findNext(event.shiftKey ? -1 : 1);
      return;
    }
    const mod = this.isMac ? event.metaKey : event.ctrlKey;
    if (!mod || event.altKey) return;
    switch (event.key.toLowerCase()) {
      case 'e':
        event.preventDefault();
        this.toggleMode();
        break;
      case 's':
        event.preventDefault();
        if (event.shiftKey) void this.saveAs();
        else void this.save();
        break;
      case 'o':
        event.preventDefault();
        if (event.shiftKey) this.outlineOpen = !this.outlineOpen;
        else void this.openFile();
        break;
      case 'n':
        event.preventDefault();
        void this.newDoc();
        break;
      case 'w':
      case 'q':
        // macOS has these in its app menu; elsewhere they close the window, which asks about unsaved files first.
        if (this.isMac || !this.native) break;
        event.preventDefault();
        void getCurrentWindow().close();
        break;
      case '\\':
        event.preventDefault();
        this.shelfOpen = !this.shelfOpen;
        break;
      case 'p':
        event.preventDefault();
        void this.print();
        break;
      case 'f':
        event.preventDefault();
        this.find();
        break;
      case '=':
      case '+':
        event.preventDefault();
        void this.stepTextScale(1);
        break;
      case '-':
        event.preventDefault();
        void this.stepTextScale(-1);
        break;
      case '0':
        event.preventDefault();
        void this.stepTextScale(0);
        break;
      case '/':
        event.preventDefault();
        this.menuOpen = false;
        this.shortcutsOpen = !this.shortcutsOpen;
        return;
      case 'g':
        if (!this.findOpen) break;
        event.preventDefault();
        this.findNext(event.shiftKey ? -1 : 1);
        break;
    }
    // A shortcut acts on the document, so neither the menu nor the shortcuts sheet stays open over it.
    if (event.defaultPrevented) this.menuOpen = this.shortcutsOpen = false;
  }
}

// Ticks or clears the task box on a list item line, which may sit inside quotes or start a footnote.
export function setTaskMark(line: string, checked: boolean): string | null {
  const match = /^((?:[ \t]*>)*[ \t]*(?:\[\^[^\]]+\]:[ \t]*)?(?:[-*+]|\d+[.)])[ \t]+\[)[ xX](\])/.exec(line);
  if (!match) return null;
  return match[1] + (checked ? 'x' : ' ') + line.slice(match[1].length + 1);
}

export const [getWorkspace, setWorkspace] = createContext<Workspace>();
