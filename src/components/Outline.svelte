<script lang="ts">
  import { getWorkspace } from '../lib/workspace.svelte';
  import type { TocEntry } from '../lib/markdown';

  const ws = getWorkspace();

  let input = $state<HTMLInputElement>();
  let list = $state<HTMLElement>();
  let query = $state('');
  let selected = $state(0);
  let returnTo: HTMLElement | null = null;

  const entries: TocEntry[] = ws.headings();
  const shown = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? entries.filter((e) => words.every((w) => e.text.toLowerCase().includes(w))) : entries;
  });
  const top = $derived(Math.min(...entries.map((e) => e.level)));

  $effect(() => {
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    input?.focus();
    return () => {
      const active = document.activeElement;
      if (!active || active === document.body) returnTo?.focus({ preventScroll: true });
    };
  });

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!shown.length) return;
      selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
      list?.children[selected]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = shown[selected];
      if (entry) void ws.jumpTo(entry);
    }
  }
</script>

<button class="scrim" tabindex="-1" aria-label="Close headings" onclick={() => (ws.outlineOpen = false)}></button>
<div class="outline" role="dialog" aria-label="Go to heading">
  <input
    bind:this={input}
    bind:value={query}
    oninput={() => (selected = 0)}
    {onkeydown}
    type="text"
    placeholder={entries.length ? 'Go to heading' : 'This document has no headings'}
    aria-label="Go to heading"
    aria-controls="outline-list"
    spellcheck="false"
    autocomplete="off"
  />
  {#if shown.length}
    <div class="list" id="outline-list" role="listbox" bind:this={list}>
      {#each shown as entry, i (entry.id)}
        <button
          class={['entry', { selected: i === selected }]}
          role="option"
          aria-selected={i === selected}
          tabindex="-1"
          style:--depth={entry.level - top}
          onmouseenter={() => (selected = i)}
          onclick={() => ws.jumpTo(entry)}>{entry.text}</button
        >
      {/each}
    </div>
  {:else if entries.length}
    <p class="none">No headings match.</p>
  {/if}
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 34;
    cursor: default;
  }

  .outline {
    position: absolute;
    top: calc(var(--bar-h) + 12px);
    left: 50%;
    z-index: 35;
    width: min(30rem, calc(100% - 32px));
    transform: translateX(-50%);
    padding: 0.4rem;
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow:
      0 16px 40px rgb(var(--shadow) / 0.18),
      0 2px 6px rgb(var(--shadow) / 0.08);
    animation: outline-in 0.16s var(--ease-out);
  }

  @keyframes outline-in {
    from {
      opacity: 0;
      transform: translate(-50%, -4px);
    }
  }

  input {
    width: 100%;
    height: 36px;
    padding: 0 0.6rem;
    border: 0;
    border-bottom: 1px solid var(--line);
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 0.875rem;
    outline: none;
  }

  input::placeholder {
    color: var(--ink-soft);
  }

  .list {
    max-height: min(24rem, 60vh);
    overflow-y: auto;
    padding-top: 0.3rem;
  }

  .entry {
    display: block;
    width: 100%;
    padding: 0.4rem 0.6rem 0.4rem calc(0.6rem + var(--depth) * 1rem);
    border-radius: var(--r-sm);
    text-align: left;
    font-size: 0.84rem;
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .entry.selected {
    background: color-mix(in oklab, var(--golden) 16%, transparent);
    color: var(--ink-strong);
  }

  .none {
    margin: 0.6rem;
    font-size: 0.8rem;
    color: var(--ink-soft);
  }
</style>
