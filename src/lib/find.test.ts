import { describe, expect, it } from 'vitest';
import { findRanges } from './find';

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

  it('skips hidden diagram sources and MathML copies', () => {
    const root = page('<div class="diagram"><pre class="diagram-source">A --> B</pre></div><span class="katex-mathml">x</span>');
    expect(findRanges(root, 'A')).toHaveLength(0);
    expect(findRanges(root, 'x')).toHaveLength(0);
  });
});
