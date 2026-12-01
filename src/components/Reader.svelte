<script lang="ts">
  import { getWorkspace, BAR_INSET } from '../lib/workspace.svelte';
  import { renderMarkdown, needsMoreLanguages, loadAllLanguages, needsMath, loadMath } from '../lib/markdown';
  import { drawDiagrams } from '../lib/diagrams';
  import { openExternal, localImageSrc, native } from '../lib/files';
  import Find from './Find.svelte';

  const ws = getWorkspace();

  let root = $state<HTMLElement>();
  let article = $state<HTMLElement>();
  let activeId = $state('');
  let finder = $state<ReturnType<typeof Find>>();
  let viewWidth = $state(0);

  const docPath = $derived(native ? ws.current?.path : undefined);
  // Bumped once more highlighting languages or maths have loaded, to render the page again.
  let loaded = $state(0);
  const rendered = $derived.by(() => {
    void loaded;
    return renderMarkdown(ws.readSource, { resolveImage: docPath ? (src) => localImageSrc(src, docPath) : undefined });
  });

  $effect(() => {
    if (needsMoreLanguages(ws.readSource)) void loadAllLanguages().then(() => loaded++);
    if (needsMath(ws.readSource)) void loadMath().then(() => loaded++);
  });

  // Diagrams are drawn once the page is on screen, and again when the theme changes.
  $effect(() => {
    void rendered;
    const theme = ws.theme;
    if (article) void drawDiagrams(article, theme);
  });
  const tocEntries = $derived(rendered.toc.filter((entry) => entry.level <= 3));
  const empty = $derived(ws.readSource.trim() === '');

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  // The contents fit when each margin beside the page has room for them.
  const tocFits = $derived(ws.measureRem !== null && viewWidth >= (ws.measureRem + 32) * rem);

  ws.reader = {
    anchor,
    scrollToLine,
    scrollToId,
    getScrollTop: () => root?.scrollTop ?? 0,
    setScrollTop: (top) => {
      if (root) root.scrollTop = top;
    },
    focus: () => root?.focus({ preventScroll: true }),
    find: () => void finder?.open(),
    findNext: (by) => finder?.step(by),
  };

  function blocks(): HTMLElement[] {
    return article ? Array.from(article.querySelectorAll<HTMLElement>('[data-line]')) : [];
  }

  function lineRange(el: HTMLElement): [number, number] {
    const start = Number(el.dataset.line);
    const end = Number(el.dataset.lineEnd ?? start + 1);
    return [start, Math.max(end, start + 1)];
  }

  // The source line sitting at the top of the viewport, and how far down it is.
  function anchor() {
    if (!root || !article) return null;
    const rootRect = root.getBoundingClientRect();
    const topY = rootRect.top + BAR_INSET;
    let containing: HTMLElement | null = null;
    let next: HTMLElement | null = null;
    for (const el of blocks()) {
      const r = el.getBoundingClientRect();
      if (r.top <= topY && r.bottom > topY) containing = el;
      else if (!next && r.top > topY) next = el;
    }
    const el = containing ?? next;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const [start, end] = lineRange(el);
    if (r.top >= topY) return { line: start, offset: r.top - rootRect.top };
    const fraction = (topY - r.top) / r.height;
    const line = Math.min(start + Math.floor(fraction * (end - start)), end - 1);
    return { line, offset: BAR_INSET };
  }

  function scrollToLine(line: number, offset: number, highlight = false) {
    if (!root || !article) return;
    let exact: HTMLElement | null = null;
    let before: HTMLElement | null = null;
    let beforeStart = -1;
    for (const el of blocks()) {
      const [start, end] = lineRange(el);
      if (start <= line && line < end) exact = el;
      if (start <= line && start >= beforeStart) {
        before = el;
        beforeStart = start;
      }
    }
    const el = exact ?? before;
    if (!el) {
      root.scrollTop = 0;
      return;
    }
    const rootRect = root.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const [start, end] = lineRange(el);
    let y: number;
    if (exact) y = r.top + ((line - start) / (end - start)) * r.height;
    else y = line >= end ? r.bottom : r.top;
    root.scrollTop += y - (rootRect.top + offset);
    if (highlight) {
      el.classList.remove('is-here');
      void el.offsetWidth;
      el.classList.add('is-here');
      el.addEventListener('animationend', () => el.classList.remove('is-here'), { once: true });
    }
  }

  function scrollToId(id: string) {
    if (!root || !article) return;
    const el = article.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (!el) return;
    const top = root.scrollTop + el.getBoundingClientRect().top - root.getBoundingClientRect().top - BAR_INSET - 20;
    root.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  let pending = false;

  function onscroll() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      updateProgress();
      updateActive();
    });
  }

  function updateProgress() {
    if (!root) return;
    const max = root.scrollHeight - root.clientHeight;
    ws.progress = max > 0 ? Math.min(1, root.scrollTop / max) : 0;
  }

  function updateActive() {
    if (!root || !article) return;
    const topY = root.getBoundingClientRect().top + BAR_INSET + 24;
    let id = '';
    for (const heading of article.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id]')) {
      if (heading.getBoundingClientRect().top <= topY) id = heading.id;
      else break;
    }
    activeId = id;
  }

  // A new page may not scroll at all, so nothing else would refresh these.
  $effect(() => {
    void rendered;
    updateProgress();
    updateActive();
  });

  async function onclick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    const copy = target.closest<HTMLButtonElement>('.code-copy');
    if (copy) {
      const code = copy.parentElement?.querySelector('code')?.textContent ?? '';
      if (await ws.copySnippet(code)) {
        copy.textContent = 'Copied';
        copy.classList.add('is-done');
        setTimeout(() => {
          copy.textContent = 'Copy';
          copy.classList.remove('is-done');
        }, 1500);
      }
      return;
    }
    const link = target.closest<HTMLAnchorElement>('a[href]');
    if (!link) return;
    const href = link.getAttribute('href') ?? '';
    event.preventDefault();
    if (href.startsWith('#')) scrollToId(decodeFragment(href.slice(1)));
    else if (/^(https?:|mailto:)/i.test(href)) void openExternal(href);
    else void ws.followLink(href);
  }

  function decodeFragment(fragment: string): string {
    try {
      return decodeURIComponent(fragment);
    } catch {
      return fragment;
    }
  }

  // Ctrl or Cmd and double-click a block to edit it: the line under the pointer opens under the cursor.
  // A plain double-click is left to select a word.
  function ondblclick(event: MouseEvent) {
    if (!(ws.isMac ? event.metaKey : event.ctrlKey)) return;
    const target = event.target as HTMLElement;
    if (target.closest('a, button, input, pre')) return;
    const block = target.closest<HTMLElement>('[data-line]');
    if (!block || !root) return;
    const r = block.getBoundingClientRect();
    const [start, end] = lineRange(block);
    const fraction = Math.min(0.999, Math.max(0, (event.clientY - r.top) / r.height));
    const line = start + Math.floor(fraction * (end - start));
    const offset = r.top + ((line - start) / (end - start)) * r.height - root.getBoundingClientRect().top;
    window.getSelection()?.removeAllRanges();
    void ws.setMode('write', { anchor: { line, offset }, moveCursor: true });
  }

  function onchange(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.classList.contains('task-check')) return;
    const item = input.closest<HTMLElement>('li[data-line]');
    // Never show a tick the file doesn't have.
    if (!item || !ws.toggleTask(Number(item.dataset.line), input.checked)) input.checked = !input.checked;
  }
</script>

<section
  class={['view', 'view-read', { 'is-active': ws.mode === 'read' }]}
  bind:this={root}
  tabindex="-1"
  aria-label="Reading"
  bind:clientWidth={viewWidth}
  {onscroll}
>
  <div class="read-grid">
    {#if ws.contentsEnabled && tocEntries.length > 1 && tocFits}
      <nav class="toc" aria-label="Contents">
        <button class="toc-toggle" aria-expanded={ws.showContents} aria-controls="toc-list" onclick={() => ws.toggleContents()}>
          Contents
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg>
        </button>
        {#if ws.showContents}
          <div class="toc-list" id="toc-list">
            {#each tocEntries as entry (entry.id)}
              <a
                class={['toc-link', `lvl-${entry.level}`, { active: entry.id === activeId }]}
                href="#{entry.id}"
                data-text={entry.text}
                onclick={(e) => {
                  e.preventDefault();
                  scrollToId(entry.id);
                }}>{entry.text}</a
              >
            {/each}
          </div>
        {/if}
      </nav>
    {/if}
    {#if empty}
      <div class="paper paper-empty">
        <p>Nothing to read yet.</p>
        <button class="btn btn-primary" onclick={() => ws.setMode('write')}>Start writing</button>
      </div>
    {:else}
      <!-- Clicks are delegated to the buttons, links and checkboxes inside, which handle keys natively. -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
      <article class="paper" bind:this={article} {onclick} {ondblclick} {onchange}>
        {@html rendered.html}
      </article>
    {/if}
  </div>
</section>

<Find bind:this={finder} {article} scroller={root} html={rendered.html} />

<style>
  .view-read {
    overflow-y: auto;
    overflow-x: hidden;
    outline: none;
    scroll-padding-top: calc(var(--bar-h) + 1rem);
  }

  .read-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, var(--measure)) minmax(0, 1fr);
    column-gap: 2rem;
    padding: calc(var(--bar-h) + 3.5rem) 1.5rem 30vh;
  }

  .read-grid > :global(.paper) {
    grid-column: 2;
    min-width: 0;
  }

  .toc {
    grid-column: 1;
    justify-self: end;
    align-self: start;
    position: sticky;
    top: calc(var(--bar-h) + 3.5rem);
    /* Grows to fit long headings, up to the width of the margin. */
    width: max-content;
    min-width: 13.5rem;
    max-width: 100%;
    max-height: calc(100dvh - var(--bar-h) - 6rem);
    overflow-y: auto;
    padding-right: 0.5rem;
    font-size: 0.78rem;
    line-height: 1.35;
    scrollbar-width: none;
  }

  .toc-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    margin-bottom: 0.35rem;
    padding: 0.32rem 0.65rem;
    border-left: 2px solid transparent;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--ink-soft);
    transition: color 0.15s;
  }

  .toc-toggle:hover {
    color: var(--ink-strong);
  }

  .toc-toggle svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 0.2s var(--ease-out);
  }

  .toc-toggle[aria-expanded='false'] svg {
    transform: rotate(-90deg);
  }

  .toc-list {
    animation: toc-in 0.18s var(--ease-out);
  }

  @keyframes toc-in {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }

  .toc-link {
    display: block;
    padding: 0.32rem 0.65rem;
    color: var(--ink-soft);
    text-decoration: none;
    border-left: 2px solid transparent;
    border-radius: 0 var(--r-sm) var(--r-sm) 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition:
      color 0.15s,
      border-color 0.15s,
      background-color 0.15s;
  }

  /* Reserves the width of the active weight so the list does not resize as the reader scrolls. */
  .toc-link::after {
    content: attr(data-text);
    display: block;
    height: 0;
    font-weight: 620;
    visibility: hidden;
  }

  .toc-link.lvl-2 {
    padding-left: 1.3rem;
  }

  .toc-link.lvl-3 {
    padding-left: 1.95rem;
    font-size: 0.74rem;
  }

  .toc-link:hover {
    color: var(--ink-strong);
    background: color-mix(in oklab, var(--golden) 9%, transparent);
  }

  .toc-link.active {
    color: var(--ink-strong);
    border-left-color: var(--golden);
    font-weight: 620;
  }

  @media (max-width: 640px) {
    .read-grid {
      padding: calc(var(--bar-h) + 2rem) 1.25rem 30vh;
    }
  }
</style>
