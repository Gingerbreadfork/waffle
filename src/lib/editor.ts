import {
  EditorState,
  EditorSelection,
  StateEffect,
  StateField,
  RangeSetBuilder,
  Compartment,
  type Range,
  type Text,
  type Transaction,
} from '@codemirror/state';
import {
  EditorView,
  keymap,
  drawSelection,
  dropCursor,
  placeholder,
  ViewPlugin,
  Decoration,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { highlightSelectionMatches, selectNextOccurrence } from '@codemirror/search';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { yamlFrontmatter } from '@codemirror/lang-yaml';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting, syntaxTree, HighlightStyle, bracketMatching, indentUnit } from '@codemirror/language';
import { styleTags, Tag, tags as t } from '@lezer/highlight';
import { findMatches, matchFrom, type Match } from './find';

export interface Anchor {
  line: number;
  offset: number;
}

export interface EditorApi {
  setContent(text: string, cursor?: number): void;
  getContent(): string;
  length(): number;
  anchor(): Anchor;
  scrollToLine(line: number, offset: number, moveCursor: boolean): void;
  replaceLine(line: number, text: string): void;
  replaceContent(text: string): void;
  insertText(text: string, at?: { x: number; y: number }): void;
  cursor(): number;
  focus(): void;
  blur(): void;
  setFocusMode(on: boolean): void;
  setSpellcheck(on: boolean): void;
  selectedText(): string;
  // Marks every match and selects the one at or after the cursor. Null stops finding.
  setFind(query: FindQuery | null): void;
  findStep(by: 1 | -1): void;
  replaceMatch(text: string): void;
  replaceAllMatches(text: string): void;
  // Where the current match is on screen, if it is drawn.
  matchRect(): ScreenRect | null;
  // Reports the match count now and whenever it changes. Returns a function that stops it.
  watchFind(listener: (status: FindStatus) => void): () => void;
  relayout(): void;
}

export interface FindQuery {
  text: string;
  matchCase: boolean;
  wholeWord: boolean;
}

export interface FindStatus {
  count: number;
  // The current match, or -1 when there are none.
  index: number;
}

export interface ScreenRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface EditorOptions {
  onChange(): void;
  onEscape(): void;
  // Image files pasted or dropped into the editor, with where they were dropped.
  onImages(images: File[], at?: { x: number; y: number }): void;
  // Text was typed or deleted while focus mode is on.
  onTyping(): void;
  onBlur(): void;
  onSelection(): void;
  // Space covered by the top bar and by the strip.
  topInset: number;
  bottomInset: number;
}

const waffleTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--ink)' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    fontVariationSettings: 'var(--mono-axes)',
    fontSize: 'var(--editor-size)',
    lineHeight: '1.75',
    overflow: 'auto',
  },
  '.cm-content': {
    maxWidth: 'calc(var(--measure) + 3rem)',
    margin: '0 auto',
    padding: 'calc(var(--bar-h) + 3.5rem) 1.5rem 60vh',
    caretColor: 'var(--golden)',
  },
  '.cm-line': { padding: '0' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--golden)', marginLeft: '-1px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
    background: 'color-mix(in oklab, var(--golden) 30%, transparent)',
  },
  '.cm-selectionMatch': { background: 'color-mix(in oklab, var(--golden) 18%, transparent)', borderRadius: '3px' },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
    background: 'color-mix(in oklab, var(--golden) 22%, transparent)',
    outline: 'none',
    borderRadius: '2px',
  },
  '.cm-placeholder': { color: 'var(--ink-soft)', fontStyle: 'italic' },
  '.cm-h1': { fontSize: '1.6em', lineHeight: '1.3' },
  '.cm-h2': { fontSize: '1.32em', lineHeight: '1.35' },
  '.cm-h3': { fontSize: '1.15em' },
});

// List markers get a tag of their own so they can keep their colour.
const listMark = Tag.define();

const markTags = { props: [styleTags({ ListMark: listMark, TaskMarker: t.processingInstruction })] };

// Later rules win, so the marks come last and stay light inside headings and bold text.
const waffleHighlight = HighlightStyle.define([
  { tag: t.heading, fontWeight: '620', color: 'var(--ink-strong)' },
  { tag: t.heading1, fontWeight: '660' },
  { tag: t.heading2, fontWeight: '640' },
  { tag: t.strong, fontWeight: '680', color: 'var(--ink-strong)' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through', color: 'var(--ink-soft)' },
  { tag: t.link, color: 'var(--blueberry)' },
  { tag: t.url, color: 'var(--blueberry)', opacity: '0.7' },
  { tag: t.monospace, background: 'var(--bg-chrome)', borderRadius: '4px' },
  { tag: t.quote, color: 'var(--ink-soft)', fontStyle: 'italic' },
  { tag: t.contentSeparator, color: 'var(--ink-soft)' },
  { tag: t.labelName, color: 'var(--ink-soft)' },
  { tag: t.escape, color: 'var(--ink-soft)' },
  { tag: t.atom, color: 'var(--toasted)', fontWeight: '600' },
  { tag: t.comment, color: 'var(--ink-soft)', fontStyle: 'italic' },
  { tag: t.keyword, color: 'var(--toasted)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--blueberry)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--berry)' },
  { tag: [t.function(t.variableName), t.definition(t.variableName), t.className, t.typeName], color: 'var(--ink-strong)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--ink)' },
  { tag: t.operator, color: 'var(--ink-soft)' },
  { tag: t.processingInstruction, color: 'var(--ink-soft)', fontWeight: '400', fontStyle: 'normal' },
  { tag: listMark, color: 'var(--toasted)', fontWeight: '400', fontStyle: 'normal' },
]);

// Heading lines take their size from the line, and their marks hang in the left margin
// so the heading text starts where body text does. The ticked x keeps its colour.

const headingLines = [1, 2, 3, 4, 5, 6].map((level) => Decoration.line({ class: `cm-h${level}` }));
const headingSpans = [1, 2, 3, 4, 5, 6].map((level) => Decoration.mark({ class: `cm-h${level}` }));
const tickMark = Decoration.mark({ class: 'cm-tick' });

const hangMarks = new Map<string, Decoration>();
function hangMark(length: number, selected: boolean): Decoration {
  const key = `${length}${selected}`;
  let mark = hangMarks.get(key);
  if (!mark) {
    mark = Decoration.mark({ class: selected ? 'cm-hang cm-hang-selected' : 'cm-hang', attributes: { style: `--hang: ${length}` } });
    hangMarks.set(key, mark);
  }
  return mark;
}

const markdownMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }

    update(update: ViewUpdate) {
      const parsed = syntaxTree(update.startState) !== syntaxTree(update.state);
      if (update.docChanged || update.viewportChanged || update.selectionSet || parsed) this.decorations = this.build(update.view);
    }

    build(view: EditorView): DecorationSet {
      const { doc, selection } = view.state;
      const marks: Range<Decoration>[] = [];
      for (const { from, to } of view.visibleRanges) {
        syntaxTree(view.state).iterate({
          from,
          to,
          enter: (node) => {
            if (node.name === 'TaskMarker') {
              if (/^\[x\]$/i.test(doc.sliceString(node.from, node.to))) marks.push(tickMark.range(node.from + 1, node.to - 1));
              return;
            }
            const heading = /^(?:ATX|Setext)Heading(\d)$/.exec(node.name);
            if (!heading) return;
            const level = Number(heading[1]);
            const line = doc.lineAt(node.from);
            const hashes = /^#+ */.exec(line.text);
            if (node.name.startsWith('Setext') || node.from !== line.from || !hashes) {
              marks.push(headingSpans[level - 1].range(node.from, node.to));
              return;
            }
            // The selection is not drawn out in the margin, so marks inside a longer selection are tinted here.
            const end = line.from + hashes[0].length;
            const selected = selection.ranges.some((range) => range.from < line.from && range.to >= end);
            marks.push(headingLines[level - 1].range(line.from), hangMark(hashes[0].length, selected).range(line.from, end));
          },
        });
      }
      return Decoration.set(marks, true);
    }
  },
  { decorations: (v) => v.decorations },
);

// Focus mode: every line outside the paragraph around the cursor is dimmed.

const setFocusMode = StateEffect.define<boolean>();

const focusModeField = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setFocusMode)) value = e.value;
    return value;
  },
});

const dimLine = Decoration.line({ class: 'cm-dim' });

const focusModePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }

    update(update: ViewUpdate) {
      const toggled = update.transactions.some((tr) => tr.effects.some((e) => e.is(setFocusMode)));
      if (update.docChanged || update.selectionSet || update.viewportChanged || toggled) {
        this.decorations = this.build(update.view);
      }
    }

    build(view: EditorView): DecorationSet {
      if (!view.state.field(focusModeField)) return Decoration.none;
      const doc = view.state.doc;
      const current = doc.lineAt(view.state.selection.main.head);
      const blank = (n: number) => /^\s*$/.test(doc.line(n).text);
      let start = current.number;
      let end = current.number;
      if (!blank(current.number)) {
        while (start > 1 && !blank(start - 1)) start--;
        while (end < doc.lines && !blank(end + 1)) end++;
      }
      const builder = new RangeSetBuilder<Decoration>();
      for (const { from, to } of view.visibleRanges) {
        for (let pos = from; pos <= to; ) {
          const line = doc.lineAt(pos);
          if (line.number < start || line.number > end) builder.add(line.from, line.from, dimLine);
          pos = line.to + 1;
        }
      }
      return builder.finish();
    }
  },
  { decorations: (v) => v.decorations },
);

// While focus mode is on, the line with the cursor is kept at one height as it moves.

const TYPEWRITER_HEIGHT = 0.42;

// Typing and cursor keys ask for the cursor to be shown. The pointer and find place it themselves.
function followsCursor(tr: Transaction): boolean {
  if (tr.isUserEvent('input.drop') || tr.isUserEvent('select.pointer') || tr.isUserEvent('select.search')) return false;
  return tr.scrollIntoView;
}

// Notes when the next request to show the cursor should be answered by the typewriter scroll.
const typewriterPlugin = ViewPlugin.fromClass(
  class {
    follow = false;

    update(update: ViewUpdate) {
      if (!update.transactions.length) return;
      const on = update.state.field(focusModeField);
      const turnedOn = on && !update.startState.field(focusModeField);
      this.follow = on && (turnedOn || update.transactions.some(followsCursor));
    }
  },
);

// The layout cannot be read from inside a scroll handler, so the scroll itself waits for the next measure.
const typewriterScroll = EditorView.scrollHandler.of((view, range) => {
  const plugin = view.plugin(typewriterPlugin);
  if (!plugin?.follow) return false;
  plugin.follow = false;
  view.requestMeasure({
    key: plugin,
    read: () => {
      const rect = view.scrollDOM.getBoundingClientRect();
      const coords = view.coordsAtPos(range.head);
      const block = view.lineBlockAt(range.head);
      const middle = coords ? (coords.top + coords.bottom) / 2 : view.documentTop + (block.top + block.bottom) / 2;
      return { delta: middle - (rect.top + rect.height * TYPEWRITER_HEIGHT), height: rect.height };
    },
    write: ({ delta, height }) => {
      if (Math.abs(delta) < 1) return;
      // A jump across the document is not animated.
      const still = Math.abs(delta) > height || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      view.scrollDOM.scrollBy({ top: delta, behavior: still ? 'instant' : 'smooth' });
    },
  });
  return true;
});

// Find: the matches for the query in the find bar, and which one is current.

interface FindState {
  query: FindQuery | null;
  matches: Match[];
  index: number;
}

const noFind: FindState = { query: null, matches: [], index: -1 };

// Starts a search. The first match at or after `from` becomes the current one.
const setFind = StateEffect.define<{ query: FindQuery | null; from: number }>();
const setFindIndex = StateEffect.define<number>();

function search(doc: Text, query: FindQuery, from: number): FindState {
  const matches = findMatches(doc.toString(), query.text, query);
  return { query, matches, index: matchFrom(matches, from) };
}

export const findField = StateField.define<FindState>({
  create: () => noFind,
  update(value, tr) {
    let next = value;
    for (const e of tr.effects) {
      if (e.is(setFind)) next = e.value.query ? search(tr.newDoc, e.value.query, e.value.from) : noFind;
      else if (e.is(setFindIndex)) next = { ...next, index: e.value };
    }
    // After an edit the current match is the one that follows where the old one was.
    if (tr.docChanged && next === value && value.query) {
      const current = value.matches[value.index];
      next = search(tr.newDoc, value.query, current ? tr.changes.mapPos(current.from, 1) : 0);
    }
    return next;
  },
  provide: (field) => EditorView.editorAttributes.from(field, (value) => ({ class: value.query ? 'cm-finding' : '' })),
});

// Replaces the current match and moves on to the next one.
export function replaceCurrent(state: EditorState, text: string) {
  const { query, matches, index } = state.field(findField);
  const match = matches[index];
  if (!query || !match) return null;
  const after = match.from + text.length;
  return state.update({
    changes: { from: match.from, to: match.to, insert: text },
    selection: { anchor: after },
    effects: setFind.of({ query, from: after }),
    userEvent: 'input.replace',
  });
}

// Replaces every match in one step, so one undo brings them all back.
export function replaceEvery(state: EditorState, text: string) {
  const { query, matches } = state.field(findField);
  if (!query || !matches.length) return null;
  return state.update({
    changes: matches.map(({ from, to }) => ({ from, to, insert: text })),
    effects: setFind.of({ query, from: 0 }),
    userEvent: 'input.replace',
  });
}

export function startFind(state: EditorState, query: FindQuery | null, from = 0) {
  return state.update({ effects: setFind.of({ query: query?.text.trim() ? query : null, from }) });
}

const matchMark = Decoration.mark({ class: 'cm-find-match' });
const currentMark = Decoration.mark({ class: 'cm-find-current' });

const findMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }

    update(update: ViewUpdate) {
      const changed = update.startState.field(findField) !== update.state.field(findField);
      if (changed || update.viewportChanged) this.decorations = this.build(update.view);
    }

    build(view: EditorView): DecorationSet {
      const { query, matches, index } = view.state.field(findField);
      if (!query || !matches.length) return Decoration.none;
      // A single letter matches nearly everywhere, so only the current match is painted.
      const paintAll = query.text.trim().length > 1;
      const builder = new RangeSetBuilder<Decoration>();
      let i = 0;
      for (const { from, to } of view.visibleRanges) {
        let lo = i;
        let hi = matches.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (matches[mid].to > from) hi = mid;
          else lo = mid + 1;
        }
        for (i = lo; i < matches.length && matches[i].from < to; i++) {
          if (i === index) builder.add(matches[i].from, matches[i].to, currentMark);
          else if (paintAll) builder.add(matches[i].from, matches[i].to, matchMark);
        }
      }
      return builder.finish();
    }
  },
  { decorations: (v) => v.decorations },
);

// Inline formatting commands that wrap or unwrap the selection, or the word at the cursor.
// `markers` lists the spellings that count as already formatted; the first is the one added.

export function toggleWrap(markers: string[]) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const changes = state.changeByRange((range) => {
      let { from, to } = range;
      if (from === to) {
        const word = state.wordAt(from);
        if (word) ({ from, to } = word);
      }
      for (const marker of markers) {
        const len = marker.length;
        // A single * beside a second one is part of bold, not italic.
        const stray = (pos: number) => len === 1 && state.sliceDoc(pos, pos + 1) === marker;
        const outside = state.sliceDoc(Math.max(0, from - len), from) === marker && state.sliceDoc(to, to + len) === marker;
        if (outside && !stray(from - len - 1) && !stray(to + len)) {
          const keep = range.empty ? EditorSelection.cursor(range.from - len) : EditorSelection.range(from - len, to - len);
          return {
            changes: [
              { from: from - len, to: from },
              { from: to, to: to + len },
            ],
            range: keep,
          };
        }
        const text = state.sliceDoc(from, to);
        if (text.length >= 2 * len && text.startsWith(marker) && text.endsWith(marker) && !stray(from + len) && !stray(to - len - 1)) {
          const inner = text.slice(len, -len);
          const keep = range.empty
            ? EditorSelection.cursor(Math.max(from, Math.min(range.from - len, from + inner.length)))
            : EditorSelection.range(from, from + inner.length);
          return { changes: { from, to, insert: inner }, range: keep };
        }
      }
      const marker = markers[0];
      const len = marker.length;
      const selected = state.sliceDoc(from, to);
      return {
        changes: { from, to, insert: marker + selected + marker },
        range: EditorSelection.range(from + len, to + len),
      };
    });
    view.dispatch(changes, { scrollIntoView: true, userEvent: 'input' });
    return true;
  };
}

function insertLink(view: EditorView): boolean {
  const changes = view.state.changeByRange((range) => {
    const text = view.state.sliceDoc(range.from, range.to);
    if (text) {
      const insert = `[${text}]()`;
      const pos = range.from + insert.length - 1;
      return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(pos) };
    }
    return { changes: { from: range.from, insert: '[]()' }, range: EditorSelection.cursor(range.from + 1) };
  });
  view.dispatch(changes, { scrollIntoView: true, userEvent: 'input' });
  return true;
}

// CodeMirror turns the browser's spelling and autocorrect off unless asked.
const spelling = new Compartment();
const spellAttributes = (on: boolean) =>
  EditorView.contentAttributes.of(on ? { spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences' } : {});

export function createEditor(parent: HTMLElement, options: EditorOptions): { api: EditorApi; destroy(): void } {
  let focusOn = false;
  let spellOn = true;
  let finding: FindQuery | null = null;
  let findListener: ((status: FindStatus) => void) | null = null;

  const extensions = [
    history(),
    drawSelection(),
    dropCursor(),
    highlightSelectionMatches(),
    bracketMatching(),
    indentUnit.of('  '),
    EditorState.tabSize.of(2),
    EditorView.lineWrapping,
    placeholder('Start writing'),
    yamlFrontmatter({
      content: markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: true, extensions: markTags }),
    }),
    syntaxHighlighting(waffleHighlight),
    waffleTheme,
    markdownMarks,
    focusModeField.init(() => focusOn),
    focusModePlugin,
    typewriterPlugin,
    typewriterScroll,
    findField,
    findMarks,
    // Keeps the cursor clear of the top bar and the strip when it is scrolled into view.
    EditorView.scrollMargins.of(() => ({ top: options.topInset, bottom: options.bottomInset })),
    keymap.of([
      { key: 'Mod-b', run: toggleWrap(['**', '__']) },
      { key: 'Mod-i', run: toggleWrap(['_', '*']) },
      { key: 'Mod-k', run: insertLink },
      {
        key: 'Escape',
        run: () => {
          options.onEscape();
          return true;
        },
      },
      { key: 'Mod-d', run: selectNextOccurrence, preventDefault: true },
      ...historyKeymap,
      ...defaultKeymap,
      indentWithTab,
    ]),
    EditorView.domEventHandlers({
      paste(event) {
        const images = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
        if (!images.length) return false;
        event.preventDefault();
        options.onImages(images);
        return true;
      },
      drop(event) {
        const images = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'));
        if (!images.length) return false;
        event.preventDefault();
        options.onImages(images, { x: event.clientX, y: event.clientY });
        return true;
      },
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) options.onChange();
      if (update.selectionSet || (update.docChanged && !update.state.selection.main.empty)) options.onSelection();
      if (update.focusChanged && !update.view.hasFocus) options.onBlur();
      const typed = update.transactions.some((tr) => tr.isUserEvent('input') || tr.isUserEvent('delete'));
      if (typed && update.view.hasFocus && update.state.field(focusModeField)) options.onTyping();
      if (update.startState.field(findField) !== update.state.field(findField)) reportFind();
    }),
  ];

  const stateFor = (doc: string, anchor = 0) =>
    EditorState.create({ doc, extensions: [extensions, spelling.of(spellAttributes(spellOn))], selection: { anchor } });

  const view = new EditorView({ parent, state: stateFor('') });

  const lineNumber = (line: number) => Math.min(Math.max(line + 1, 1), view.state.doc.lines);

  function reportFind() {
    const { matches, index } = view.state.field(findField);
    findListener?.({ count: matches.length, index });
  }

  // The text edges of the screen, inside the bar and the strip.
  function textArea() {
    const rect = view.scrollDOM.getBoundingClientRect();
    return { top: rect.top + options.topInset, bottom: rect.bottom - options.bottomInset };
  }

  // Where a new search starts: the cursor if it is on screen, otherwise the top of the screen.
  function findOrigin(): number {
    const { from } = view.state.selection.main;
    const area = textArea();
    const block = view.lineBlockAt(from);
    const top = block.top + view.documentTop;
    if (top + block.height > area.top && top < area.bottom) return from;
    return view.lineBlockAtHeight(area.top - view.documentTop).from;
  }

  // Selects a match, scrolling only when it is not already in view.
  function showMatch(index: number) {
    const match = view.state.field(findField).matches[index];
    if (!match) return;
    const area = textArea();
    const start = view.coordsAtPos(match.from, 1);
    const end = view.coordsAtPos(match.to, -1);
    const inView = start && end && start.top >= area.top + 8 && end.bottom <= area.bottom - 8;
    const range = EditorSelection.range(match.from, match.to);
    view.dispatch({
      selection: range,
      effects: [setFindIndex.of(index), ...(inView ? [] : [EditorView.scrollIntoView(range, { y: 'center' })])],
      userEvent: 'select.search',
    });
  }

  const api: EditorApi = {
    // A new document gets a fresh state so undo history never crosses documents.
    setContent(text, cursor) {
      const pos = Math.min(cursor ?? 0, text.length);
      view.setState(stateFor(text, pos));
      const effects: StateEffect<unknown>[] = [EditorView.scrollIntoView(pos, { y: 'center' })];
      if (finding) effects.push(setFind.of({ query: finding, from: pos }));
      view.dispatch({ effects });
      options.onSelection();
    },
    getContent: () => view.state.doc.toString(),
    length: () => view.state.doc.length,
    anchor() {
      const rect = view.scrollDOM.getBoundingClientRect();
      const docTop = view.documentTop;
      const head = view.state.selection.main.head;
      const cursorBlock = view.lineBlockAt(head);
      const top = cursorBlock.top + docTop;
      const bottom = cursorBlock.bottom + docTop;
      if (top >= rect.top + options.topInset && bottom <= rect.bottom) {
        return { line: view.state.doc.lineAt(head).number - 1, offset: top - rect.top };
      }
      const block = view.lineBlockAtHeight(rect.top + options.topInset - docTop);
      return { line: view.state.doc.lineAt(block.from).number - 1, offset: block.top + docTop - rect.top };
    },
    scrollToLine(line, offset, moveCursor) {
      const pos = view.state.doc.line(lineNumber(line)).from;
      // The scroll margins already keep the line below the bar.
      const yMargin = Math.max(options.topInset, offset) - options.topInset;
      view.dispatch({
        effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin }),
        ...(moveCursor ? { selection: { anchor: pos } } : {}),
      });
      if (moveCursor) return;
      // If the cursor ended up off screen, bring it to the line now in view.
      view.requestMeasure({
        read: () => {
          const rect = view.scrollDOM.getBoundingClientRect();
          const block = view.lineBlockAt(view.state.selection.main.head);
          const top = block.top + view.documentTop;
          return top < rect.top + options.topInset || top > rect.bottom - 24;
        },
        write: (offscreen) => {
          if (offscreen) view.dispatch({ selection: { anchor: pos } });
        },
      });
    },
    replaceLine(line, text) {
      const l = view.state.doc.line(lineNumber(line));
      view.dispatch({ changes: { from: l.from, to: l.to, insert: text } });
    },
    // Replaces only the part that differs, so the cursor and undo history survive a reload.
    replaceContent(text) {
      const current = view.state.doc.toString();
      let start = 0;
      while (start < current.length && start < text.length && current[start] === text[start]) start++;
      let end = 0;
      const room = Math.min(current.length, text.length) - start;
      while (end < room && current[current.length - 1 - end] === text[text.length - 1 - end]) end++;
      if (start === current.length && start === text.length) return;
      view.dispatch({ changes: { from: start, to: current.length - end, insert: text.slice(start, text.length - end) } });
    },
    insertText(text, at) {
      const pos = (at && view.posAtCoords(at)) ?? view.state.selection.main.head;
      view.dispatch({ changes: { from: pos, insert: text }, selection: { anchor: pos + text.length }, scrollIntoView: true, userEvent: 'input' });
      view.focus();
    },
    cursor: () => view.state.selection.main.head,
    focus: () => view.focus(),
    blur: () => view.contentDOM.blur(),
    setFocusMode(on) {
      focusOn = on;
      if (view.state.field(focusModeField) === on) return;
      const effects: StateEffect<unknown>[] = [setFocusMode.of(on)];
      // Turning it on brings the cursor's line to the typewriter height.
      if (on) effects.push(EditorView.scrollIntoView(view.state.selection.main.head));
      view.dispatch({ effects });
    },
    setSpellcheck(on) {
      spellOn = on;
      view.dispatch({ effects: spelling.reconfigure(spellAttributes(on)) });
    },
    selectedText() {
      const { from, to } = view.state.selection.main;
      return view.state.sliceDoc(from, to);
    },
    setFind(query) {
      finding = query?.text.trim() ? query : null;
      view.dispatch(startFind(view.state, finding, finding ? findOrigin() : 0));
      showMatch(view.state.field(findField).index);
    },
    findStep(by) {
      const { matches, index } = view.state.field(findField);
      if (!matches.length) return;
      const { from, to } = view.state.selection.main;
      const current = matches[index];
      let next: number;
      // Step from the cursor if it has moved off the current match.
      if (current && current.from === from && current.to === to) next = (index + by + matches.length) % matches.length;
      else if (by > 0) next = matchFrom(matches, to);
      else next = (matchFrom(matches, from) - 1 + matches.length) % matches.length;
      showMatch(next);
    },
    replaceMatch(text) {
      const tr = replaceCurrent(view.state, text);
      if (!tr) return;
      view.dispatch(tr);
      showMatch(view.state.field(findField).index);
    },
    replaceAllMatches(text) {
      const tr = replaceEvery(view.state, text);
      if (tr) view.dispatch(tr);
    },
    matchRect() {
      const { matches, index } = view.state.field(findField);
      const match = matches[index];
      const start = match && view.coordsAtPos(match.from, 1);
      const end = match && view.coordsAtPos(match.to, -1);
      if (!start || !end) return null;
      // A match that wraps is treated as covering its lines from edge to edge.
      if (end.top >= start.bottom) {
        const content = view.contentDOM.getBoundingClientRect();
        return { left: content.left, right: content.right, top: start.top, bottom: end.bottom };
      }
      return { left: start.left, right: end.right, top: start.top, bottom: end.bottom };
    },
    watchFind(listener) {
      findListener = listener;
      reportFind();
      return () => {
        if (findListener === listener) findListener = null;
      };
    },
    // The column width is set in CSS, which the editor does not watch.
    relayout: () => view.requestMeasure(),
  };

  return { api, destroy: () => view.destroy() };
}
