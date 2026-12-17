<script lang="ts">
  import { getWorkspace, BAR_INSET } from '../lib/workspace.svelte';
  import { renderMarkdown, contentsEntries, needsMoreLanguages, loadAllLanguages, needsMath, loadMath } from '../lib/markdown';
  import { drawDiagrams } from '../lib/diagrams';
  import { openExternal, localImageSrc, native } from '../lib/files';
  import Find from './Find.svelte';

  const ws = getWorkspace();

  let root = $state<HTMLElement>();
  let grid = $state<HTMLElement>();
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
  const tocEntries = $derived(contentsEntries(rendered.toc));
  const empty = $derived(ws.readSource.trim() === '');

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  // The page, its padding and gaps, and the narrowest margin the contents can use: --toc-min below.
  const tocShown = $derived(tocEntries.length > 1 && viewWidth >= (ws.measureRem + 17) * rem);

  ws.reader = {
    anchor,
    scrollToLine,
    scrollToId,
    getScrollTop: () => root?.scrollTop ?? 0,
    setScrollTop: (top) => {
      if (root) root.scrollTop = top;
      settleBar();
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
    settleBar();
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
    if (headings.includes(el)) pin(id);
    const top = root.scrollTop + el.getBoundingClientRect().top - root.getBoundingClientRect().top - BAR_INSET - 20;
    root.scrollTo({ top, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  let pending = false;

  function onscroll() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      rested = null;
      updateProgress();
      updateBar();
      if (pinned) pin(pinned);
      else updateActive();
    });
  }

  function updateProgress() {
    if (!root) return;
    const max = root.scrollHeight - root.clientHeight;
    ws.progress = max > 0 ? Math.min(1, root.scrollTop / max) : 0;
  }

  // The headings in the contents, in order.
  let headings: HTMLElement[] = [];

  // Marks the last heading above a line a third of the way down the view. Over the final
  // stretch the line sinks to the bottom, so the headings at the end still get their turn.
  function updateActive() {
    if (!root) return;
    const view = root.getBoundingClientRect();
    const max = root.scrollHeight - root.clientHeight;
    const stretch = Math.min(max, (view.height * 2) / 3);
    const sunk = stretch > 0 ? Math.max(0, root.scrollTop - (max - stretch)) / stretch : 0;
    const lineY = view.top + view.height / 3 + Math.min(1, sunk) * ((view.height * 2) / 3);
    let id = '';
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= lineY) id = heading.id;
      else break;
    }
    activeId = id;
  }

  let pinned = '';
  let pinTimer: ReturnType<typeof setTimeout> | undefined;

  // A heading that was asked for stays marked until the page has stopped moving,
  // as one near the end can't reach the line.
  function pin(id: string) {
    pinned = activeId = id;
    clearTimeout(pinTimer);
    pinTimer = setTimeout(() => (pinned = ''), 150);
  }

  // How far the page must move one way before the bar follows it.
  const HIDE_AFTER = 24;
  const SHOW_AFTER = 6;
  let lastTop = 0;
  let travel = 0;

  // The bar leaves while the page moves down and returns when it moves up or reaches the top.
  function updateBar() {
    if (!root) return;
    const max = root.scrollHeight - root.clientHeight;
    const top = Math.min(Math.max(root.scrollTop, 0), max);
    const delta = top - lastTop;
    lastTop = top;
    if (ws.mode !== 'read' || top <= BAR_INSET) {
      travel = 0;
      ws.barHidden = false;
      return;
    }
    if (!delta) return;
    travel = delta > 0 === travel > 0 ? travel + delta : delta;
    if (travel > HIDE_AFTER) ws.barHidden = true;
    else if (travel < -SHOW_AFTER) ws.barHidden = false;
  }

  // Keeps a jump made by the app from counting as the reader scrolling.
  function settleBar() {
    lastTop = root?.scrollTop ?? 0;
    travel = 0;
  }

  // Another document or room starts with the bar showing.
  $effect(() => {
    void ws.current?.id;
    void ws.mode;
    travel = 0;
    ws.barHidden = false;
  });

  // A new page may not scroll at all, so nothing else would refresh these.
  $effect(() => {
    void rendered;
    const page = article;
    headings = page ? tocEntries.flatMap((entry) => page.querySelector<HTMLElement>(`#${CSS.escape(entry.id)}`) ?? []) : [];
    updateProgress();
    updateActive();
  });

  let fontsReady = $state(false);
  void document.fonts.ready.then(() => (fontsReady = true));

  // A table that overflows the column however its cells wrap is given the room it asks for.
  $effect(() => {
    void rendered;
    void viewWidth;
    void ws.measureRem;
    void fontsReady;
    if (!article) return;
    const wraps = Array.from(article.querySelectorAll<HTMLElement>('.table-wrap'));
    for (const wrap of wraps) wrap.classList.remove('is-wide');
    const wide = wraps.filter((wrap) => wrap.scrollWidth > wrap.clientWidth);
    for (const wrap of wide) wrap.classList.add('is-wide');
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

  // Opens the writing room with the cursor on the source line of `block` shown at `clientY`.
  function editAt(block: HTMLElement, clientY: number) {
    if (!root) return;
    const r = block.getBoundingClientRect();
    const [start, end] = lineRange(block);
    const fraction = Math.min(0.999, Math.max(0, (clientY - r.top) / (r.height || 1)));
    const line = start + Math.floor(fraction * (end - start));
    const offset = r.top + ((line - start) / (end - start)) * r.height - root.getBoundingClientRect().top;
    window.getSelection()?.removeAllRanges();
    void ws.setMode('write', { anchor: { line, offset }, moveCursor: true });
  }

  // Ctrl or Cmd and double-click a block to edit it: the line under the pointer opens under the cursor.
  // A plain double-click is left to select a word.
  function ondblclick(event: MouseEvent) {
    if (!(ws.isMac ? event.metaKey : event.ctrlKey)) return;
    const target = event.target as HTMLElement;
    if (target.closest('a, button, input, pre')) return;
    const block = target.closest<HTMLElement>('[data-line]');
    if (block) editAt(block, event.clientY);
  }

  const EDIT_SIZE = 26;
  // The margin the edit button needs beside the page.
  const EDIT_GUTTER = 34;
  const EDIT_REST = 400;

  // The block the pointer is resting on, and where its edit button sits in the grid.
  let rested = $state.raw<{ block: HTMLElement; top: number; left: number; page: typeof rendered } | null>(null);
  // Dropped once the page is rendered again, which replaces the block.
  const edit = $derived(rested?.page === rendered ? rested : null);
  let rest: ReturnType<typeof setTimeout> | undefined;

  function onpointermove(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    clearTimeout(rest);
    if (event.buttons) return;
    const target = event.target as HTMLElement;
    rest = setTimeout(() => offerEdit(target), EDIT_REST);
  }

  function onpointerleave() {
    clearTimeout(rest);
    rested = null;
  }

  function offerEdit(target: HTMLElement) {
    if (target.closest('.edit-here')) return;
    const block = article?.contains(target) ? target.closest<HTMLElement>('[data-line]') : null;
    if (!block || !article || !grid || !root) {
      rested = null;
      return;
    }
    const origin = grid.getBoundingClientRect();
    const left = article.getBoundingClientRect().left - origin.left - EDIT_GUTTER;
    if (left < 0) {
      rested = null;
      return;
    }
    const r = block.getBoundingClientRect();
    const line = firstLine(block);
    const visibleTop = root.getBoundingClientRect().top + BAR_INSET + 8;
    const y = Math.min(Math.max(line.top + (line.height - EDIT_SIZE) / 2, visibleTop), Math.max(r.top, r.bottom - EDIT_SIZE));
    rested = { block, top: y - origin.top, left, page: rendered };
  }

  // Where the first line of text in a block sits, or the top of a block that opens with none.
  function firstLine(block: HTMLElement): { top: number; height: number } {
    const r = block.getBoundingClientRect();
    if (!block.matches('figure, .diagram, hr')) {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        const rect = range.getClientRects()[0];
        if (rect?.height) return rect;
      }
    }
    return { top: r.top, height: Math.min(r.height, EDIT_SIZE) };
  }

  function editHere(event: MouseEvent) {
    if (!edit) return;
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    editAt(edit.block, r.top + r.height / 2);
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
  {onpointermove}
  {onpointerleave}
>
  <div class={['read-grid', { 'has-toc': tocShown }]} bind:this={grid}>
    {#if tocShown}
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
      {#if edit}
        <button
          class="edit-here"
          style:top="{edit.top}px"
          style:left="{edit.left}px"
          tabindex="-1"
          aria-label="Edit here"
          data-tip="Edit here"
          data-key="{ws.modKey} double-click"
          onclick={editHere}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 15.5l.7-3.2 8.3-8.3a1.3 1.3 0 0 1 1.8 0l.7.7a1.3 1.3 0 0 1 0 1.8l-8.3 8.3-3.2.7zM12.4 5.1l2.5 2.5" /></svg>
        </button>
      {/if}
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
    /* Lets the grid measure the view in cqw */
    container-type: inline-size;
  }

  .read-grid {
    --pad: 1.5rem;
    --gap: 2rem;
    --toc-min: 0px;
    /* The room left over once the page has its full width */
    --free: calc(100cqw - 2 * var(--pad) - 2 * var(--gap) - var(--measure));
    --bleed: 0px;
    position: relative;
    display: grid;
    grid-template-columns: minmax(var(--toc-min), 1fr) minmax(0, var(--measure)) minmax(0, 1fr);
    column-gap: var(--gap);
    padding: calc(var(--bar-h) + 3.5rem) var(--pad) 30vh;
  }

  /* How far a wide block may run past the page: the gap and the margin on its right */
  @supports (width: 1cqw) {
    .read-grid {
      --bleed: calc(var(--gap) + max(0px, var(--free) - max(var(--toc-min), var(--free) / 2)));
    }
  }

  /* The contents keep a margin of their own, and the page moves off centre when that takes more than half the room. */
  .read-grid.has-toc {
    --toc-min: 10rem;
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
    min-width: min(13.5rem, 100%);
    max-width: 100%;
    max-height: calc(100dvh - var(--bar-h) - 6rem);
    overflow-y: auto;
    padding-right: 0.5rem;
    font-size: var(--ui-md);
    line-height: 1.35;
    scrollbar-width: none;
  }

  .toc-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 28px;
    margin-bottom: 0.25rem;
    padding: 0 0.65rem;
    border-left: 2px solid transparent;
    border-radius: 0 var(--r-sm) var(--r-sm) 0;
    font-size: var(--ui-sm);
    font-weight: 600;
    color: var(--ink-soft);
    transition:
      color 0.15s,
      background-color 0.15s;
  }

  .toc-toggle:hover {
    color: var(--ink-strong);
    background: var(--hover);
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
    font-size: var(--ui-sm);
  }

  .toc-link:hover {
    color: var(--ink-strong);
    background: var(--hover);
  }

  .toc-link.active {
    color: var(--ink-strong);
    border-left-color: var(--here);
    font-weight: 620;
  }

  /* Sits in the gap beside the page, level with the block it edits */
  .edit-here {
    position: absolute;
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    border-radius: var(--r-sm);
    color: var(--ink-soft);
    animation: edit-in 0.18s var(--ease-out);
    transition:
      color 0.15s,
      background-color 0.15s;
  }

  .edit-here:hover {
    color: var(--ink-strong);
    background: var(--hover);
  }

  .edit-here svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  @keyframes edit-in {
    from {
      opacity: 0;
    }
  }

  @media (max-width: 640px) {
    .read-grid {
      --pad: 1.25rem;
      padding-top: calc(var(--bar-h) + 2rem);
    }
  }

  @media print {
    .edit-here {
      display: none;
    }
  }
</style>
