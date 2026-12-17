import MarkdownIt from 'markdown-it';
import type { MarkdownIt as MarkdownItInstance, StateCore, Token } from 'markdown-it';
import footnote from 'markdown-it-footnote';
import hljsCommon from 'highlight.js/lib/common';
import type { HLJSApi } from 'highlight.js';
import DOMPurify from 'dompurify';

export interface TocEntry {
  level: number;
  text: string;
  id: string;
  line: number;
}

export interface Rendered {
  html: string;
  toc: TocEntry[];
}

type Env = { toc?: TocEntry[] };

// The common languages are bundled; the rest load the first time a page needs one.
let hljs: HLJSApi = hljsCommon;
let allLanguages: Promise<void> | null = null;

export function needsMoreLanguages(src: string): boolean {
  if (hljs !== hljsCommon) return false;
  for (const match of src.matchAll(/^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*([^\s`{]+)/gm)) {
    if (!hljs.getLanguage(match[1])) return true;
  }
  return false;
}

// Maths is rendered by KaTeX, which loads the first time a page has a $ formula.
let mathLoading: Promise<void> | null = null;
let mathReady = false;

export function needsMath(src: string): boolean {
  return !mathReady && /\$\$[\s\S]+?\$\$|(?:^|[^\\$])\$[^\s$](?:[^$\n]*?[^\s\\$])?\$(?!\d)/m.test(src);
}

export function loadMath(): Promise<void> {
  mathLoading ??= Promise.all([import('@vscode/markdown-it-katex'), import('katex/dist/katex.min.css')]).then(([module]) => {
    // The plugin is CommonJS, so its function may sit one default deeper.
    const plugin = (module.default as unknown as { default?: typeof module.default }).default ?? module.default;
    md.use(plugin, { throwOnError: false });
    mathReady = true;
  });
  return mathLoading;
}

export function loadAllLanguages(): Promise<void> {
  allLanguages ??= import('highlight.js').then(({ default: full }) => {
    hljs = full;
  });
  return allLanguages;
}

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      } catch {
        /* fall through to plain text */
      }
    }
    return '';
  },
});

md.use(frontMatter);
md.use(footnote);
md.use(taskLists);
md.use(headingIds);
md.use(sourceLines);

// Fenced code keeps its source lines on the <pre> so the reader can map it back.
const defaultFence = md.renderer.rules.fence!;
md.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const lang = token.info.trim().split(/\s+/)[0] ?? '';
  const lines = token.map ? ` data-line="${token.map[0]}" data-line-end="${token.map[1]}"` : '';
  // Mermaid diagrams are drawn by the reader once the page is on screen.
  if (lang === 'mermaid') return `<div class="diagram"${lines}><pre class="diagram-source">${md.utils.escapeHtml(token.content)}</pre></div>\n`;
  const html = defaultFence(tokens, idx, options, env, self);
  const attrs = lines + (lang ? ` data-lang="${md.utils.escapeHtml(lang)}"` : '');
  return html.replace(/^<pre/, `<pre class="code-block"${attrs}`);
};

const defaultCodeBlock = md.renderer.rules.code_block!;
md.renderer.rules.code_block = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const html = defaultCodeBlock(tokens, idx, options, env, self);
  const attrs = token.map ? ` data-line="${token.map[0]}" data-line-end="${token.map[1]}"` : '';
  return html.replace(/^<pre/, `<pre class="code-block"${attrs}`);
};

// YAML front matter at the very top, as Jekyll, Hugo and Obsidian write it.
const FRONT_MATTER = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/;

export function splitFrontMatter(src: string): { yaml: string | null; body: string } {
  const match = FRONT_MATTER.exec(src);
  return match ? { yaml: match[1], body: src.slice(match[0].length) } : { yaml: null, body: src };
}

// Top-level `key: value` pairs. Nested values and list items are joined onto their key.
export function frontMatterFields(yaml: string): [string, string][] {
  const fields: [string, string][] = [];
  for (const line of yaml.split('\n')) {
    const pair = /^([^\s:#][^:]*):[ \t]*(.*)$/.exec(line);
    const value = (pair ? pair[2] : line.replace(/^\s*-?\s*/, '')).trim().replace(/^(["'])(.*)\1$/, '$2');
    if (pair) fields.push([pair[1].trim(), value]);
    else if (fields.length && value && !value.startsWith('#')) {
      const last = fields[fields.length - 1];
      last[1] = last[1] ? `${last[1]}, ${value}` : value;
    }
  }
  return fields;
}

function frontMatter(m: MarkdownItInstance) {
  m.block.ruler.before('hr', 'front_matter', (state, startLine, endLine, silent) => {
    if (startLine !== 0 || state.bMarks[0] !== 0) return false;
    const match = FRONT_MATTER.exec(state.src);
    if (!match) return false;
    const lines = match[0].replace(/\n$/, '').split('\n').length;
    if (lines > endLine) return false;
    if (silent) return true;
    const token = state.push('front_matter', '', 0);
    token.content = match[1];
    token.block = true;
    token.map = [0, lines];
    state.line = lines;
    return true;
  });
  m.renderer.rules.front_matter = (tokens, idx, _options, _env, self) => {
    const token = tokens[idx];
    const rows = frontMatterFields(token.content)
      .map(([key, value]) => `<dt>${m.utils.escapeHtml(key)}</dt><dd>${m.utils.escapeHtml(value)}</dd>`)
      .join('');
    return `<details class="front-matter"${self.renderAttrs(token)}><summary>Properties</summary><dl>${rows}</dl></details>\n`;
  };
}

function sourceLines(m: MarkdownItInstance) {
  m.core.ruler.push('source_lines', (state: StateCore) => {
    for (const t of state.tokens) {
      if (!t.map || t.nesting === -1 || t.hidden) continue;
      if (t.type === 'inline' || t.type === 'fence' || t.type === 'code_block') continue;
      t.attrSet('data-line', String(t.map[0]));
      t.attrSet('data-line-end', String(t.map[1]));
    }
  });
}

function taskLists(m: MarkdownItInstance) {
  m.core.ruler.after('inline', 'task_lists', (state: StateCore) => {
    const tokens = state.tokens;
    for (let i = 2; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.type !== 'inline') continue;
      if (tokens[i - 1].type !== 'paragraph_open' || tokens[i - 2].type !== 'list_item_open') continue;
      const first = t.children?.[0];
      if (!first || first.type !== 'text') continue;
      const match = /^\[([ xX])\](?:\s+|$)/.exec(first.content);
      if (!match) continue;
      const checked = match[1] !== ' ';
      first.content = first.content.slice(match[0].length);
      const box = new state.Token('html_inline', '', 0);
      // Named after its item, as the box sits outside the text it belongs to.
      const label = m.utils.escapeHtml(inlineText(t) || 'Task');
      box.content = `<input type="checkbox" class="task-check" aria-label="${label}"${checked ? ' checked' : ''}>`;
      t.children!.unshift(box);
      tokens[i - 2].attrJoin('class', checked ? 'task done' : 'task');
    }
  });
}

function headingIds(m: MarkdownItInstance) {
  m.core.ruler.push('heading_ids', (state: StateCore) => {
    const env = state.env as Env;
    const toc: TocEntry[] = (env.toc = []);
    const used = new Map<string, number>();
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.type !== 'heading_open') continue;
      const text = inlineText(tokens[i + 1]);
      let id = slugify(text) || 'section';
      const n = used.get(id) ?? 0;
      used.set(id, n + 1);
      if (n) id = `${id}-${n}`;
      // Set as the id after sanitising, which strips ids such as "title" that name page properties.
      t.attrSet('data-heading-id', id);
      toc.push({ level: Number(t.tag[1]), text, id, line: t.map?.[0] ?? 0 });
    }
  });
}

function inlineText(t: Token | undefined): string {
  if (!t?.children) return t?.content ?? '';
  return t.children
    .filter((c) => c.type === 'text' || c.type === 'code_inline')
    .map((c) => c.content)
    .join('')
    .trim();
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    const href = node.getAttribute('href') ?? '';
    if (/^(https?:|mailto:)/i.test(href)) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  }
});

export interface RenderOptions {
  // Maps an image's src to one the webview can load, or returns it unchanged.
  resolveImage?: (src: string) => string;
  // For a page outside the app: no copy buttons, language labels or source lines.
  bare?: boolean;
}

export function renderMarkdown(src: string, opts: RenderOptions = {}): Rendered {
  const env: Env = {};
  const raw = md.render(src, env);
  // The page shares the app's document, so a <style> block would restyle the whole app.
  // Returns the sanitiser's own inert body, so images don't load before their paths are resolved.
  const body = DOMPurify.sanitize(raw, { ADD_ATTR: ['target'], FORBID_TAGS: ['style'], RETURN_DOM: true }) as HTMLElement;
  const html = finishHtml(body, opts);
  return { html, toc: env.toc ?? [] };
}

// Reader affordances added after sanitising: scrollable tables, captioned
// figures, and a copy button plus language label on code blocks.
function finishHtml(body: HTMLElement, { resolveImage, bare }: RenderOptions): string {
  const doc = body.ownerDocument;
  for (const heading of doc.querySelectorAll<HTMLElement>('[data-heading-id]')) {
    heading.id = heading.dataset.headingId!;
    heading.removeAttribute('data-heading-id');
  }
  if (resolveImage) {
    for (const img of doc.querySelectorAll('img')) {
      const src = img.getAttribute('src');
      if (src) img.setAttribute('src', resolveImage(src));
    }
  }
  for (const table of doc.querySelectorAll('table')) {
    const wrap = doc.createElement('div');
    wrap.className = 'table-wrap';
    table.replaceWith(wrap);
    wrap.append(table);
  }
  for (const p of doc.querySelectorAll('p')) {
    const img = p.firstElementChild;
    if (!img || img.tagName !== 'IMG' || p.childElementCount !== 1 || p.textContent?.trim()) continue;
    const figure = doc.createElement('figure');
    for (const attr of ['data-line', 'data-line-end']) {
      const v = p.getAttribute(attr);
      if (v) figure.setAttribute(attr, v);
    }
    figure.append(img);
    const alt = img.getAttribute('alt');
    if (alt) {
      const caption = doc.createElement('figcaption');
      caption.textContent = alt;
      figure.append(caption);
    }
    p.replaceWith(figure);
  }
  if (bare) {
    // A saved page can't change the file, so its task boxes only show their state.
    for (const box of doc.querySelectorAll('input.task-check')) box.setAttribute('disabled', '');
    // MathML alone needs no stylesheet or fonts, so it's what a saved page keeps.
    for (const el of doc.querySelectorAll('.katex-html')) el.remove();
    for (const el of doc.querySelectorAll('[data-line]')) {
      el.removeAttribute('data-line');
      el.removeAttribute('data-line-end');
    }
    return body.innerHTML;
  }
  for (const pre of doc.querySelectorAll('pre:not(.diagram-source)')) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'code-copy';
    button.textContent = 'Copy';
    pre.append(button);
    const lang = pre.getAttribute('data-lang');
    if (lang) {
      const label = doc.createElement('span');
      label.className = 'code-lang';
      label.textContent = lang;
      pre.append(label);
    }
  }
  return body.innerHTML;
}

// The headings listed beside the page. A lone title at the top is left out and
// the rest move up a level, as the page already shows it.
export function contentsEntries(toc: TocEntry[], depth = 3): TocEntry[] {
  const titled = toc[0]?.level === 1 && toc.every((entry, i) => i === 0 || entry.level > 1);
  const entries = titled ? toc.slice(1).map((entry) => ({ ...entry, level: entry.level - 1 })) : toc;
  return entries.filter((entry) => entry.level <= depth);
}

// The document's headings, without rendering it.
export function outline(src: string): TocEntry[] {
  const env: Env = {};
  md.parse(src, env);
  return env.toc ?? [];
}

export function docStats(src: string): { words: number; minutes: number } {
  const text = splitFrontMatter(src)
    .body.replace(/(`{3,}|~{3,})[\s\S]*?\1/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ');
  const words = (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? []).length;
  const minutes = words === 0 ? 0 : Math.max(1, Math.round(words / 230));
  return { words, minutes };
}

// Lines from the start of `src`, without splitting the whole text first.
function* lines(src: string): Generator<string> {
  let start = 0;
  while (start <= src.length) {
    const end = src.indexOf('\n', start);
    if (end < 0) {
      yield src.slice(start);
      return;
    }
    yield src.slice(start, end);
    start = end + 1;
  }
}

export function deriveTitle(text: string): string {
  const { yaml, body: src } = splitFrontMatter(text);
  const field = yaml && frontMatterFields(yaml).find(([key]) => key.toLowerCase() === 'title');
  if (field?.[1]) return cleanInline(field[1]);
  const h = /^[ \t]{0,3}#[ \t]+(.+?)[ \t]*#*[ \t]*$/m.exec(src);
  if (h) return cleanInline(h[1]);
  for (const line of lines(src)) {
    const s = line.trim();
    if (!s || /^(```|~~~|---|\*\*\*|___|<)/.test(s)) continue;
    const t = cleanInline(s.replace(/^#{1,6}\s+|^[-*+]\s+(\[[ xX]\]\s+)?|^\d+[.)]\s+|^>\s*/, ''));
    if (t) return t.length > 64 ? t.slice(0, 61).trimEnd() + '…' : t;
  }
  return 'Untitled';
}

export function snippet(src: string, title: string): string {
  for (const line of lines(splitFrontMatter(src).body)) {
    const s = line.trim();
    if (!s || /^(#{1,6}(\s|$)|```|~~~|---|\*\*\*|___|<|\|)/.test(s)) continue;
    const t = cleanInline(s.replace(/^[-*+]\s+(\[[ xX]\]\s+)?|^\d+[.)]\s+|^>\s*/, ''));
    if (t && t !== title) return t.length > 90 ? t.slice(0, 87).trimEnd() + '…' : t;
  }
  return '';
}

function cleanInline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`]+/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}
