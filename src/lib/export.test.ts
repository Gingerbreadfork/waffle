import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';
import { exportPage } from './export';

describe('exportPage', () => {
  it('builds a standalone page that follows the app styles', async () => {
    const { html } = renderMarkdown('# Notes\n\n- [x] done\n\n```js\nlet a = 1;\n```\n', { bare: true });
    const page = await exportPage('Notes & <stuff>', html);
    expect(page).toContain('<title>Notes &amp; &lt;stuff&gt;</title>');
    expect(page).toMatch(/src: url\(data:font\/woff2;base64,/);
    expect(page).toContain('prefers-color-scheme: dark');
    expect(page).toContain('.hljs-keyword');
    expect(page).toMatch(/<input[^>]*disabled/);
    expect(page).not.toContain('data-line');
    expect(page).not.toContain('code-copy"');
    expect(page).toContain('--bleed:');
  });
});
