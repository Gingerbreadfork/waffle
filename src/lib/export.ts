import tokens from '../styles/tokens.css?raw';
import reader from '../styles/reader.css?raw';
import hljs from '../styles/hljs.css?raw';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

// The reading face, embedded so the page looks the same on machines without it.
async function fontFaces(): Promise<string> {
  const [normal, italic] = await Promise.all([
    import('@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2?inline'),
    import('@fontsource-variable/fraunces/files/fraunces-latin-full-italic.woff2?inline'),
  ]);
  const face = (src: string, style: string) =>
    `@font-face { font-family: 'Fraunces Variable'; font-style: ${style}; font-display: swap; font-weight: 100 900; ` +
    `font-stretch: 100%; src: url(${src}) format('woff2-variations'); }`;
  return `${face(normal.default, 'normal')}\n${face(italic.default, 'italic')}`;
}

// A standalone page that looks like the reading room and follows the reader's light or dark setting.
export async function exportPage(title: string, body: string): Promise<string> {
  const lang = escapeHtml(navigator.language || 'en');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
<style>
${await fontFaces()}
${tokens}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); }
main.paper { max-width: 42rem; margin: 0 auto; padding: 4rem 1.5rem 8rem; --bleed: max(0px, (100vw - 42rem) / 2 - 0.5rem); }
.paper .table-wrap { width: min-content; min-width: 100%; max-width: calc(100% + var(--bleed)); }
@media print { main.paper { --bleed: 0px; } }
@media (prefers-color-scheme: dark) { .diagram-svg svg { background: #f7f4ee; border-radius: 10px; padding: 0.75rem; } }
${reader}
${hljs}
</style>
</head>
<body>
<main class="paper">
${body}
</main>
</body>
</html>
`;
}
