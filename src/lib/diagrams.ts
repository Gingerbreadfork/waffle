import type { Mermaid } from 'mermaid';

// Mermaid is large, so it loads the first time a page has a diagram.
let loading: Promise<Mermaid> | null = null;
let count = 0;

function load(): Promise<Mermaid> {
  loading ??= import('mermaid').then((module) => module.default);
  return loading;
}

function configure(mermaid: Mermaid, theme: string): void {
  if (theme === 'neutral') {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral' });
    return;
  }
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    darkMode: theme === 'dark',
    fontFamily: "'Recursive Variable', system-ui, sans-serif",
    themeVariables: {
      fontSize: '14px',
      background: token('--bg'),
      mainBkg: token('--bg-raised'),
      primaryColor: token('--bg-raised'),
      primaryTextColor: token('--ink'),
      primaryBorderColor: token('--line-strong'),
      secondaryColor: token('--bg-chrome'),
      tertiaryColor: token('--bg'),
      textColor: token('--ink'),
      lineColor: token('--ink-soft'),
      nodeBorder: token('--line-strong'),
      clusterBkg: token('--bg-chrome'),
      clusterBorder: token('--line'),
      edgeLabelBackground: token('--bg'),
      noteBkgColor: token('--bg-chrome'),
      noteTextColor: token('--ink'),
      noteBorderColor: token('--line-strong'),
    },
  });
}

// Draws every Mermaid block in `root` that isn't drawn yet in `theme`: the app's light or
// dark colours, or 'neutral' for a page saved outside the app. The source stays in the block.
export async function drawDiagrams(root: ParentNode, theme: 'light' | 'dark' | 'neutral'): Promise<void> {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>('.diagram')).filter((b) => b.dataset.drawn !== theme);
  if (!blocks.length) return;
  const mermaid = await load();
  configure(mermaid, theme);
  for (const block of blocks) {
    const source = block.querySelector('.diagram-source')?.textContent ?? '';
    const target = block.querySelector('.diagram-svg') ?? block.appendChild(block.ownerDocument.createElement('div'));
    target.className = 'diagram-svg';
    try {
      const { svg } = await mermaid.render(`diagram-${++count}`, source);
      target.innerHTML = svg;
      block.classList.remove('diagram-error');
      // The drawn width, which lets a wide diagram take more room than the column.
      const width = Number(target.querySelector('svg')?.getAttribute('viewBox')?.trim().split(/[\s,]+/)[2]);
      if (width > 0) block.style.setProperty('--diagram-width', `${Math.ceil(width)}px`);
      else block.style.removeProperty('--diagram-width');
    } catch (err) {
      console.warn(err);
      target.textContent = "Couldn't draw this diagram";
      block.classList.add('diagram-error');
      block.style.removeProperty('--diagram-width');
    }
    block.dataset.drawn = theme;
  }
}
