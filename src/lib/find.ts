// Find in both rooms. Matching works on plain text; the reading room then turns matches into
// DOM ranges, painted with the CSS highlight API so the page itself is never changed.

export interface FindOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
}

export interface Match {
  from: number;
  to: number;
}

const BLOCKS = new Set([
  'ARTICLE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'H1', 'H2', 'H3', 'H4', 'H5',
  'H6', 'LI', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TD', 'TH', 'TR', 'UL',
]);

// Controls, a diagram's hidden source and the MathML copy of each formula.
const SKIP = '.code-copy, .code-lang, .diagram-source, .katex-mathml';

// Spaces in the query match any spacing, including one line break, so a phrase wrapped in the source is found.
const GAP = '(?:[^\\S\\n]+|[^\\S\\n]*\\n[^\\S\\n]*)';

const WORD = /[\p{L}\p{N}_]/u;

// Quotes and dashes are typographic only on the page, so plain ones typed in the box still match.
function fold(text: string): string {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');
}

// True when neither end of the match continues into a longer word.
function standsAlone(text: string, from: number, to: number): boolean {
  const joinsBefore = from > 0 && WORD.test(text[from]) && WORD.test(text[from - 1]);
  const joinsAfter = to < text.length && WORD.test(text[to - 1]) && WORD.test(text[to]);
  return !joinsBefore && !joinsAfter;
}

export function findMatches(text: string, query: string, options: FindOptions = {}): Match[] {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const source = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(GAP);
  const pattern = new RegExp(source, options.matchCase ? 'gu' : 'giu');

  const folded = fold(text);
  const matches: Match[] = [];
  for (let found = pattern.exec(folded); found; found = pattern.exec(folded)) {
    const from = found.index;
    const to = from + found[0].length;
    if (options.wholeWord && !standsAlone(folded, from, to)) {
      // A whole word may still start inside the text just passed over.
      pattern.lastIndex = from + (folded.codePointAt(from)! > 0xffff ? 2 : 1);
      continue;
    }
    matches.push({ from, to });
  }
  return matches;
}

// The first match starting at or after `pos`, wrapping to the first. -1 when there are none.
export function matchFrom(matches: Match[], pos: number): number {
  let lo = 0;
  let hi = matches.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (matches[mid].from >= pos) hi = mid;
    else lo = mid + 1;
  }
  if (lo < matches.length) return lo;
  return matches.length ? 0 : -1;
}

function blockOf(el: Element, root: Element): Element {
  let node = el;
  while (node !== root && !BLOCKS.has(node.tagName) && node.parentElement) node = node.parentElement;
  return node;
}

// The index of the last start at or before `pos`.
function locate(starts: number[], pos: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function findRanges(root: Element, query: string, options: FindOptions = {}): Range[] {
  if (!query.trim()) return [];

  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = '';
  let block: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) continue;
    const owner = blockOf(parent, root);
    // A character no query can match keeps matches inside one block.
    if (owner !== block) {
      text += '\0';
      block = owner;
    }
    nodes.push(node as Text);
    starts.push(text.length);
    text += (node as Text).data;
  }

  return findMatches(text, query, options).map(({ from, to }) => {
    const first = locate(starts, from);
    const last = locate(starts, to - 1);
    const range = document.createRange();
    range.setStart(nodes[first], from - starts[first]);
    range.setEnd(nodes[last], to - starts[last]);
    return range;
  });
}

// The first range that ends below `y`, or the first range if none does.
export function firstBelow(ranges: Range[], y: number): number {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ranges[mid].getBoundingClientRect().bottom > y) hi = mid;
    else lo = mid + 1;
  }
  return lo < ranges.length ? lo : 0;
}
