import { describe, expect, it } from 'vitest';
import { renderMarkdown, contentsEntries, deriveTitle, snippet, docStats, needsMoreLanguages, loadAllLanguages, needsMath, loadMath } from './markdown';

describe('renderMarkdown', () => {
  it('marks blocks with their source lines', () => {
    const { html } = renderMarkdown('# Title\n\nFirst\nparagraph\n\n- item\n');
    expect(html).toMatch(/<h1 data-line="0" data-line-end="1" id="title">/);
    expect(html).toContain('<p data-line="2" data-line-end="4">');
    expect(html).toContain('<li data-line="5" data-line-end="6">');
  });

  it('wraps tables, captions lone images and labels code', () => {
    const { html } = renderMarkdown('| a |\n| - |\n| b |\n\n![A cat](cat.png)\n\n```js\nx\n```\n');
    expect(html).toContain('<div class="table-wrap"><table');
    expect(html).toMatch(/<figure[^>]*><img src="cat.png" alt="A cat"><figcaption>A cat<\/figcaption><\/figure>/);
    expect(html).toContain('<span class="code-lang">js</span>');
  });

  it('resolves image paths without loading the originals', () => {
    const { html } = renderMarkdown('![x](a.png)', { resolveImage: (src) => `asset://${src}` });
    expect(html).toContain('src="asset://a.png"');
  });

  it('drops style blocks and scripts but keeps safe HTML', () => {
    const { html } = renderMarkdown('Text\n\n<style>body{display:none}</style>\n\n<script>alert(1)</script>\n\n<kbd>Ctrl</kbd>\n');
    expect(html).not.toContain('<style');
    expect(html).not.toContain('<script');
    expect(html).toContain('<kbd>Ctrl</kbd>');
  });

  it('turns task items into checkboxes', () => {
    const { html } = renderMarkdown('- [x] done\n- [ ] todo\n> - [ ] quoted\n');
    expect(html.match(/class="task-check"/g)).toHaveLength(3);
    expect(html).toContain('class="task done"');
  });

  it('names each task box after its item', () => {
    const { html } = renderMarkdown('- [ ] buy *oat* `milk` & "eggs"\n- [x]\n');
    expect(html).toContain('aria-label="buy oat milk &amp; &quot;eggs&quot;"');
    expect(html).toContain('aria-label="Task" checked');
  });

  it('collects the contents with unique ids', () => {
    const { toc } = renderMarkdown('# A\n\n## B\n\n## B\n');
    expect(toc.map((e) => e.id)).toEqual(['a', 'b', 'b-1']);
  });
});

describe('contentsEntries', () => {
  const levels = (src: string) => contentsEntries(renderMarkdown(src).toc).map((e) => `${e.level} ${e.text}`);

  it('leaves out a lone title and promotes the rest', () => {
    expect(levels('# T\n\n## A\n\n### B\n\n#### C\n\n##### D\n')).toEqual(['1 A', '2 B', '3 C']);
  });

  it('keeps every heading when there are several top-level ones', () => {
    expect(levels('# A\n\n## B\n\n# C\n\n#### D\n')).toEqual(['1 A', '2 B', '1 C']);
  });

  it('keeps a top-level heading that is not the first', () => {
    expect(levels('## A\n\n# B\n')).toEqual(['2 A', '1 B']);
  });
});

describe('deriveTitle and snippet', () => {
  it('prefers the first top-level heading', () => {
    expect(deriveTitle('Intro line\n\n# Real *title*\n')).toBe('Real title');
  });

  it('falls back to the first line of text', () => {
    expect(deriveTitle('- [ ] buy [milk](x)\n')).toBe('buy milk');
    expect(deriveTitle('')).toBe('Untitled');
  });

  it('skips headings and the title for the snippet', () => {
    expect(snippet('# Title\n\n## Sub\n\nBody text here\n', 'Title')).toBe('Body text here');
  });
});

describe('docStats', () => {
  it('counts words outside code', () => {
    expect(docStats("It's a [linked](u) word.\n\n```\nnot counted\n```\n").words).toBe(4);
  });
});

describe('heading ids', () => {
  it('keeps ids that share a name with page properties', () => {
    const { html } = renderMarkdown('# Title\n\n## Images\n\n## Links\n');
    expect(html).toMatch(/<h1 [^>]*id="title"/);
    expect(html).toMatch(/<h2 [^>]*id="images"/);
    expect(html).toMatch(/<h2 [^>]*id="links"/);
  });

  it('still strips such ids from raw HTML', () => {
    const { html } = renderMarkdown('<p id="title">x</p>\n');
    expect(html).not.toContain('id="title"');
  });
});

describe('front matter', () => {
  const src = '---\ntitle: "Field notes"\ntags:\n  - a\n  - b\n---\n# Heading\n\nBody text\n';

  it('renders as folded properties that keep their source lines', () => {
    const { html } = renderMarkdown(src);
    expect(html).toMatch(/<details class="front-matter" data-line="0" data-line-end="6"><summary>Properties<\/summary><dl>/);
    expect(html).toContain('<dt>title</dt><dd>Field notes</dd><dt>tags</dt><dd>a, b</dd>');
    expect(html).not.toContain('<hr');
    expect(html).toMatch(/<h1 data-line="6"/);
  });

  it('gives the title, and stays out of the snippet and word count', () => {
    expect(deriveTitle(src)).toBe('Field notes');
    expect(deriveTitle('---\ndate: 2026\n---\n# Heading\n')).toBe('Heading');
    expect(snippet(src, 'Field notes')).toBe('Body text');
    expect(docStats(src).words).toBe(3);
  });

  it('only counts at the very top', () => {
    const { html } = renderMarkdown('Text\n\n---\na: b\n---\n');
    expect(html).not.toContain('front-matter');
  });
});

describe('highlighting languages', () => {
  it('loads languages beyond the common set when a page needs one', async () => {
    const src = '```haskell\nmain = putStrLn "hi"\n```\n';
    expect(needsMoreLanguages(src)).toBe(true);
    expect(renderMarkdown(src).html).not.toContain('hljs-');
    await loadAllLanguages();
    expect(needsMoreLanguages(src)).toBe(false);
    expect(renderMarkdown(src).html).toContain('hljs-');
  });
});

describe('maths and diagrams', () => {
  it('spots formulas but not prices', () => {
    expect(needsMath('Euler: $e^{i\\pi} + 1 = 0$')).toBe(true);
    expect(needsMath('$$\nx^2\n$$')).toBe(true);
    expect(needsMath('It costs $5 or $10.')).toBe(false);
  });

  it('renders formulas once maths has loaded, keeping only MathML for saved pages', async () => {
    await loadMath();
    expect(renderMarkdown('Area $\\pi r^2$.').html).toContain('class="katex"');
    const bare = renderMarkdown('Area $\\pi r^2$.', { bare: true }).html;
    expect(bare).toContain('<math');
    expect(bare).not.toContain('katex-html');
  });

  it('leaves Mermaid fences as diagram blocks with their source', () => {
    const { html } = renderMarkdown('```mermaid\ngraph LR\n  A --> B\n```\n');
    expect(html).toContain('<div class="diagram" data-line="0" data-line-end="4"><pre class="diagram-source">graph LR\n  A --&gt; B\n</pre></div>');
    expect(html).not.toContain('code-copy');
  });
});
