import { describe, expect, it } from 'vitest';
import { findMatches, findRanges, matchFrom } from './find';

function page(html: string): HTMLElement {
  const root = document.createElement('article');
  root.innerHTML = html;
  return root;
}

describe('findRanges', () => {
  it('matches across inline elements and is case-insensitive', () => {
    const root = page('<p>A <strong>waffle</strong> Iron</p>');
    expect(findRanges(root, 'waffle iron').map((r) => r.toString())).toEqual(['waffle Iron']);
  });

  it('lets straight quotes and hyphens find typographic ones', () => {
    const root = page('<p>It’s “done” – mostly</p>');
    expect(findRanges(root, `it's "done" - mostly`)).toHaveLength(1);
  });

  it('matches a phrase broken across source lines', () => {
    const root = page('<p>golden\nsyrup</p>');
    expect(findRanges(root, 'golden syrup')).toHaveLength(1);
  });

  it('never matches across blocks or inside controls', () => {
    const root = page('<p>end</p><p>start</p><pre><code>copy</code><button class="code-copy">Copy</button></pre>');
    expect(findRanges(root, 'end start')).toHaveLength(0);
    expect(findRanges(root, 'copy')).toHaveLength(1);
  });

  it('applies match case and whole word on the page', () => {
    const root = page('<p>Cat <em>cat</em>alogue <strong>cat</strong></p>');
    expect(findRanges(root, 'cat')).toHaveLength(3);
    expect(findRanges(root, 'cat', { matchCase: true })).toHaveLength(2);
    expect(findRanges(root, 'cat', { wholeWord: true }).map((r) => r.toString())).toEqual(['Cat', 'cat']);
  });

  it('skips hidden diagram sources and MathML copies', () => {
    const root = page('<div class="diagram"><pre class="diagram-source">A --> B</pre></div><span class="katex-mathml">x</span>');
    expect(findRanges(root, 'A')).toHaveLength(0);
    expect(findRanges(root, 'x')).toHaveLength(0);
  });
});

describe('findMatches', () => {
  const texts = (text: string, query: string, options = {}) => findMatches(text, query, options).map((m) => text.slice(m.from, m.to));

  it('counts every match and ignores case unless asked', () => {
    const text = 'Waffle, waffle and WAFFLE';
    expect(findMatches(text, 'waffle')).toHaveLength(3);
    expect(texts(text, 'waffle', { matchCase: true })).toEqual(['waffle']);
    expect(findMatches(text, 'Waffle', { matchCase: true })).toEqual([{ from: 0, to: 6 }]);
  });

  it('finds nothing for an empty query', () => {
    expect(findMatches('some text', '   ')).toEqual([]);
  });

  it('keeps to whole words when asked', () => {
    const text = 'cat concat cats cat. Cat';
    expect(findMatches(text, 'cat')).toHaveLength(5);
    expect(findMatches(text, 'cat', { wholeWord: true }).map((m) => m.from)).toEqual([0, 16, 21]);
    expect(findMatches(text, 'cat', { wholeWord: true, matchCase: true })).toHaveLength(2);
  });

  it('treats accented letters, digits and underscores as part of a word', () => {
    expect(findMatches('café cafés caf_ caf2 caf', 'caf', { wholeWord: true }).map((m) => m.from)).toEqual([21]);
  });

  it('only guards the ends of the query that are letters', () => {
    expect(texts('use c++ here, not abc++', 'c++', { wholeWord: true })).toEqual(['c++']);
    expect(texts('#tag and a#tag', '#tag', { wholeWord: true })).toEqual(['#tag', '#tag']);
  });

  it('finds a whole word that starts inside a rejected match', () => {
    expect(findMatches('ax-x-x b', 'x-x', { wholeWord: true })).toEqual([{ from: 3, to: 6 }]);
  });

  it('matches across one line break but not a blank line', () => {
    expect(findMatches('golden\nsyrup', 'golden syrup')).toHaveLength(1);
    expect(findMatches('golden  \n  syrup', 'golden syrup')).toHaveLength(1);
    expect(findMatches('golden\n\nsyrup', 'golden syrup')).toHaveLength(0);
  });
});

describe('matchFrom', () => {
  const matches = [
    { from: 2, to: 4 },
    { from: 10, to: 12 },
  ];

  it('picks the first match at or after a position', () => {
    expect(matchFrom(matches, 0)).toBe(0);
    expect(matchFrom(matches, 2)).toBe(0);
    expect(matchFrom(matches, 3)).toBe(1);
  });

  it('wraps to the first match, and reports none', () => {
    expect(matchFrom(matches, 11)).toBe(0);
    expect(matchFrom([], 0)).toBe(-1);
  });
});
