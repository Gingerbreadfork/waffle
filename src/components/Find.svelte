<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { getWorkspace, BAR_INSET } from '../lib/workspace.svelte';
  import { findRanges, firstBelow } from '../lib/find';
  import type { FindStatus } from '../lib/editor';

  let { article, scroller, html }: { article?: HTMLElement; scroller?: HTMLElement; html: string } = $props();

  const ws = getWorkspace();

  let bar = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let replaceInput = $state<HTMLInputElement>();
  let query = $state('');
  // What was last searched for; it trails the box by a moment while typing.
  let searchQuery = $state('');
  let typing: ReturnType<typeof setTimeout> | undefined;
  let matchCase = $state(false);
  let wholeWord = $state(false);
  let replaceOpen = $state(false);
  let replacement = $state('');
  // Matches on the page in the reading room, and the editor's own count in the writing room.
  let ranges = $state.raw<Range[]>([]);
  let index = $state(0);
  let inEditor = $state.raw<FindStatus>({ count: 0, index: -1 });
  // Shown in place of the count after Replace all.
  let notice = $state('');
  // How far the bar has moved down to uncover the current match.
  let dodge = $state(0);
  let searched: string | null = null;

  const writing = $derived(ws.mode === 'write');
  const total = $derived(writing ? inEditor.count : ranges.length);
  const current = $derived(writing ? inEditor.index : index);
  const replaceKey = ws.isMac ? '⌥⌘F' : 'Ctrl H';

  // While open in the reading room, searches again when the query or the page changes. A new
  // query moves to the match nearest the top of the screen; a re-rendered page keeps the current one.
  $effect(() => {
    void html;
    const active = ws.findOpen && ws.mode === 'read';
    const found = active && article ? findRanges(article, searchQuery, { matchCase, wholeWord }) : [];
    const key = active ? JSON.stringify([searchQuery, matchCase, wholeWord]) : null;
    const fresh = key !== null && key !== searched;
    searched = key;
    untrack(() => {
      ranges = found;
      if (fresh) {
        const top = (scroller?.getBoundingClientRect().top ?? 0) + BAR_INSET;
        index = firstBelow(found, top);
        reveal(found[index]);
      } else {
        index = Math.min(index, Math.max(found.length - 1, 0));
      }
    });
  });

  $effect(() => {
    if (!ws.findOpen || ws.mode !== 'read' || !('highlights' in CSS)) return;
    const here = ranges[index];
    // A single letter matches nearly everywhere, so only the current match is painted.
    const rest = new Highlight();
    if (searchQuery.trim().length > 1) for (const range of ranges) if (range !== here) rest.add(range);
    CSS.highlights.set('find', rest);
    if (here) CSS.highlights.set('find-current', new Highlight(here));
    return () => {
      CSS.highlights.delete('find');
      CSS.highlights.delete('find-current');
    };
  });

  // In the writing room the editor does the matching and reports the count.
  $effect(() => {
    if (!ws.findOpen || ws.mode !== 'write') return;
    const editor = ws.editor;
    if (!editor) return;
    const stop = editor.watchFind((status) => (inEditor = status));
    return () => {
      stop();
      editor.setFind(null);
    };
  });

  $effect(() => {
    if (!ws.findOpen || ws.mode !== 'write') return;
    ws.editor?.setFind({ text: searchQuery, matchCase, wholeWord });
  });

  // The bar steps down when the current match sits under it and the page cannot scroll it clear.
  $effect(() => {
    void [ranges, index, inEditor, replaceOpen, writing];
    if (!ws.findOpen) {
      dodge = 0;
      return;
    }
    const check = () => untrack(stepAside);
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(check)));
    const afterScroll = setTimeout(check, 350);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(afterScroll);
    };
  });

  // Where the bar rests, whatever it is doing at this moment.
  function restingBox() {
    const stage = (bar!.offsetParent ?? document.body).getBoundingClientRect();
    const left = stage.left + bar!.offsetLeft;
    const top = stage.top + bar!.offsetTop;
    return { left, top, right: left + bar!.offsetWidth, bottom: top + bar!.offsetHeight };
  }

  function stepAside() {
    if (!bar) return;
    const match = writing ? ws.editor?.matchRect() : ranges[index]?.getBoundingClientRect();
    const cover = restingBox();
    const under = match && match.right > cover.left && match.left < cover.right && match.bottom > cover.top - 4 && match.top < cover.bottom + 4;
    dodge = under ? Math.round(match.bottom + 10 - cover.top) : 0;
  }

  export async function open(withReplace = false) {
    const selection = window.getSelection();
    let picked = '';
    if (ws.mode === 'write') picked = ws.editor?.selectedText() ?? '';
    else if (article?.contains(selection?.anchorNode ?? null)) picked = selection?.toString() ?? '';
    picked = picked.trim();
    if (picked && !picked.includes('\n')) query = picked;
    clearTimeout(typing);
    searchQuery = query;
    notice = '';
    if (withReplace && ws.mode === 'write') replaceOpen = true;
    ws.findOpen = true;
    await tick();
    const field = withReplace && query && replaceInput ? replaceInput : input;
    field?.focus();
    field?.select();
  }

  export function step(by: 1 | -1) {
    notice = '';
    if (ws.mode === 'write') {
      ws.editor?.findStep(by);
      return;
    }
    if (!ranges.length) return;
    index = (index + by + ranges.length) % ranges.length;
    reveal(ranges[index]);
  }

  function reveal(range: Range | undefined) {
    if (!range || !scroller || !bar) return;
    range.startContainer.parentElement?.closest('details:not([open])')?.setAttribute('open', '');

    // Code blocks and wide tables scroll sideways on their own.
    for (let el = range.startContainer.parentElement; el && el !== scroller; el = el.parentElement) {
      if (el.scrollWidth <= el.clientWidth || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
      const box = el.getBoundingClientRect();
      const r = range.getBoundingClientRect();
      if (r.left < box.left || r.right > box.right) el.scrollLeft += r.left - box.left - box.width / 3;
    }

    const view = scroller.getBoundingClientRect();
    const r = range.getBoundingClientRect();
    const cover = restingBox();
    const underBar = r.right > cover.left && r.left < cover.right;
    const top = underBar ? cover.bottom + 8 : view.top + BAR_INSET + 8;
    if (r.top < top || r.bottom > view.bottom - 24) scroller.scrollTop += r.top - (view.top + view.height / 3);
  }

  // Searches for what is in the box now, without waiting for typing to pause.
  function commit(): boolean {
    if (searchQuery === query) return false;
    clearTimeout(typing);
    searchQuery = query;
    return true;
  }

  function oninput() {
    notice = '';
    clearTimeout(typing);
    typing = setTimeout(() => (searchQuery = query), 100);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!commit()) step(event.shiftKey ? -1 : 1);
  }

  function toggleReplace() {
    replaceOpen = !replaceOpen;
  }

  function replaceOne() {
    notice = '';
    if (!commit()) ws.editor?.replaceMatch(replacement);
  }

  function replaceAll() {
    if (commit() || !total) return;
    const count = total;
    ws.editor?.replaceAllMatches(replacement);
    notice = `${count.toLocaleString()} replaced`;
  }

  function onreplacekey(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (ws.isMac ? event.metaKey : event.ctrlKey) replaceAll();
    else replaceOne();
  }

  // Opens the bar with its Replace row from anywhere in the writing room.
  function onwindowkey(event: KeyboardEvent) {
    if (ws.mode !== 'write' || event.defaultPrevented || event.shiftKey) return;
    const wanted = ws.isMac
      ? event.metaKey && event.altKey && event.code === 'KeyF'
      : event.ctrlKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === 'h';
    if (!wanted) return;
    event.preventDefault();
    void open(true);
  }
</script>

<svelte:window onkeydown={onwindowkey} />

<div
  class={['find', { show: ws.findOpen, writing }]}
  role="search"
  aria-label={writing ? 'Find and replace' : 'Find in document'}
  inert={!ws.findOpen}
  bind:this={bar}
  style:--dodge="{dodge}px"
>
  <div class="row">
    {#if writing}
      <button
        class="icon-btn disclose"
        aria-label="Replace"
        aria-expanded={replaceOpen}
        aria-controls="find-replace"
        aria-keyshortcuts={ws.isMac ? 'Alt+Meta+F' : 'Control+H'}
        data-tip={replaceOpen ? 'Hide replace' : 'Replace'}
        data-key={replaceKey}
        onclick={toggleReplace}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 5.5L12.5 10L8 14.5" /></svg>
      </button>
    {/if}
    <svg class="glyph glass" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5" /><path d="M12.2 12.2l4.3 4.3" /></svg>
    <input bind:this={input} bind:value={query} {oninput} {onkeydown} type="text" placeholder="Find" aria-label="Find" spellcheck="false" autocomplete="off" />
    <button
      class="toggle"
      aria-label="Match case"
      aria-pressed={matchCase}
      data-tip="Match case"
      onclick={() => {
        matchCase = !matchCase;
        notice = '';
      }}>Aa</button
    >
    <button
      class="toggle"
      aria-label="Whole word"
      aria-pressed={wholeWord}
      data-tip="Whole word"
      onclick={() => {
        wholeWord = !wholeWord;
        notice = '';
      }}><span class="word">ab</span></button
    >
    {#if ws.findOpen && (notice || searchQuery.trim())}
      <span class="count" aria-live="polite">
        {#if notice}
          {notice}
        {:else if total}
          <span class="long">{current + 1} of {total}</span><span class="short" aria-hidden="true">{current + 1}/{total}</span>
        {:else}
          <span class="long">No matches</span><span class="short" aria-hidden="true">0</span>
        {/if}
      </span>
    {/if}
    <span class="rule" aria-hidden="true"></span>
    <button class="icon-btn" aria-label="Previous match" aria-keyshortcuts="Shift+F3" data-tip="Previous" data-key="⇧ Enter" disabled={!total} onclick={() => step(-1)}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 12.5L10 8l4.5 4.5" /></svg>
    </button>
    <button class="icon-btn" aria-label="Next match" aria-keyshortcuts="F3" data-tip="Next" data-key="Enter" disabled={!total} onclick={() => step(1)}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 8L10 12.5L14.5 8" /></svg>
    </button>
    <button class="icon-btn" aria-label="Close find" aria-keyshortcuts="Escape" data-tip="Close" data-key="Esc" onclick={() => ws.closeFind()}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" /></svg>
    </button>
  </div>
  {#if writing && replaceOpen}
    <div class="row replace" id="find-replace">
      <svg class="glyph" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7h11.5M12.5 4l3 3-3 3M16 13H4.5M7.5 10l-3 3 3 3" /></svg>
      <input
        bind:this={replaceInput}
        bind:value={replacement}
        onkeydown={onreplacekey}
        type="text"
        placeholder="Replace with"
        aria-label="Replace with"
        spellcheck="false"
        autocomplete="off"
      />
      <button class="act" data-tip="Replace this match" data-key="Enter" disabled={!total} onclick={replaceOne}>Replace</button>
      <button
        class="act"
        aria-label="Replace all"
        data-tip="Replace all"
        data-key="{ws.modKey} Enter"
        disabled={!total}
        onclick={replaceAll}>All</button
      >
    </div>
  {/if}
</div>

<style>
  .find {
    position: absolute;
    top: calc(var(--bar-h) + 10px);
    right: 18px;
    z-index: 15;
    width: min(26rem, calc(100% - 36px));
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow:
      0 12px 32px rgb(var(--shadow) / 0.14),
      0 2px 6px rgb(var(--shadow) / 0.06);
    opacity: 0;
    visibility: hidden;
    transform: translateY(calc(var(--dodge) - 4px));
    transition:
      opacity 0.16s var(--ease-out),
      transform 0.2s var(--ease-out),
      border-color 0.15s,
      visibility 0s linear 0.16s;
  }

  .find.show {
    opacity: 1;
    visibility: visible;
    transform: translateY(var(--dodge));
    transition-delay: 0s;
  }

  /* The bar's own edge marks a focused box, since the boxes have no border of their own. */
  .find:has(input:focus-visible) {
    border-color: var(--line-control);
  }

  .row {
    height: 38px;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 4px 0 10px;
  }

  .writing .row {
    padding-left: 4px;
  }

  .replace {
    border-top: 1px solid var(--line);
    padding-right: 5px;
  }

  /* Lines the Replace box up under the Find box. */
  .replace .glyph {
    margin-left: 30px;
  }

  .glyph {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: var(--ink-soft);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke 0.15s;
  }

  .row:has(input:focus-visible) .glyph {
    stroke: var(--ink-strong);
  }

  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 6px 0 8px;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: var(--ui-md);
  }

  input::placeholder {
    color: var(--ink-soft);
  }

  input:focus-visible {
    outline: none;
  }

  .toggle {
    flex: none;
    width: 26px;
    height: 24px;
    border-radius: 5px;
    display: inline-grid;
    place-items: center;
    font-size: var(--ui-sm);
    font-weight: 560;
    color: var(--ink-soft);
    transition:
      background-color 0.15s,
      color 0.15s;
  }

  .toggle:hover {
    background: var(--hover);
    color: var(--ink-strong);
  }

  .toggle[aria-pressed='true'] {
    background: color-mix(in oklab, var(--ink) 14%, transparent);
    color: var(--ink-strong);
  }

  /* A bracket under the letters, for a word taken whole. */
  .word {
    padding: 0 2px;
    line-height: 1.1;
    border: solid currentColor;
    border-width: 0 1px 1px;
    border-radius: 0 0 2px 2px;
  }

  .count {
    flex: none;
    padding: 0 4px 0 8px;
    font-size: var(--ui-sm);
    color: var(--ink-soft);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .short {
    display: none;
  }

  .rule {
    width: 1px;
    height: 18px;
    margin: 0 4px;
    background: var(--line);
    flex: none;
  }

  .icon-btn {
    width: 30px;
    height: 30px;
  }

  .icon-btn svg {
    width: 18px;
    height: 18px;
  }

  .disclose {
    width: 26px;
  }

  .disclose svg {
    width: 16px;
    height: 16px;
    transition: transform 0.16s var(--ease-out);
  }

  .disclose[aria-expanded='true'] svg {
    transform: rotate(90deg);
  }

  .icon-btn:disabled,
  .act:disabled {
    opacity: 0.4;
    cursor: default;
    background: none;
    color: var(--ink-soft);
  }

  .act {
    flex: none;
    height: 26px;
    padding: 0 0.6rem;
    border-radius: 5px;
    font-size: var(--ui-sm);
    font-weight: 560;
    color: var(--ink);
    background: color-mix(in oklab, var(--ink) 7%, transparent);
    transition: background-color 0.15s;
  }

  .act + .act {
    margin-left: 2px;
  }

  .act:hover:not(:disabled) {
    background: color-mix(in oklab, var(--ink) 12%, transparent);
  }

  @media (max-width: 460px) {
    .find {
      right: 8px;
      width: calc(100% - 16px);
    }

    .writing .glass,
    .rule {
      display: none;
    }

    /* Out of sight but still announced. */
    .long {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    .short {
      display: inline;
    }

    .replace .glyph {
      margin-left: 6px;
    }
  }

  @media print {
    .find {
      display: none;
    }
  }
</style>
