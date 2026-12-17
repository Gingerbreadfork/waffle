<script lang="ts">
  import { getWorkspace } from '../lib/workspace.svelte';
  import type { TocEntry } from '../lib/markdown';

  const ws = getWorkspace();

  let panel = $state<HTMLElement>();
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
  const length = $derived.by(() => {
    const { words, minutes } = ws.stats;
    const count = `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}`;
    return minutes > 0 ? `${count} · ${minutes} min read` : count;
  });

  $effect(() => {
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    input?.focus();
    return () => {
      const active = document.activeElement;
      if (active && active !== document.body && !panel?.contains(active)) return;
      // If what had focus has closed since, the page takes it.
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
      else (ws.mode === 'read' ? ws.reader : ws.editor)?.focus();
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
    } else if (event.key === 'Tab') {
      // Tab stays in the box, the only stop in the panel.
      event.preventDefault();
      input?.focus();
    }
  }
</script>

<button class="scrim" tabindex="-1" aria-label="Close headings" onclick={() => (ws.outlineOpen = false)}></button>
<div class="outline" role="dialog" aria-modal="true" aria-label="Go to heading" tabindex="-1" bind:this={panel} {onkeydown}>
  <input
    bind:this={input}
    bind:value={query}
    oninput={() => (selected = 0)}
    type="text"
    role="combobox"
    placeholder={entries.length ? 'Go to heading' : 'This document has no headings'}
    aria-label="Go to heading"
    aria-expanded={shown.length > 0}
    aria-controls="outline-list"
    aria-activedescendant={shown.length ? `outline-entry-${selected}` : undefined}
    aria-autocomplete="list"
    spellcheck="false"
    autocomplete="off"
  />
  {#if shown.length}
    <div class="list" id="outline-list" role="listbox" aria-label="Headings" bind:this={list}>
      {#each shown as entry, i (entry.id)}
        <button
          class={['entry', { selected: i === selected }]}
          id="outline-entry-{i}"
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
  <p class="length">{length}</p>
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
    font-size: var(--ui-lg);
  }

  /* The box always holds focus here, so its rule darkens in place of a ring. */
  input:focus-visible {
    outline: none;
    border-radius: 0;
    border-bottom-color: var(--line-control);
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
    min-height: 32px;
    padding: 0.35rem 0.6rem 0.35rem calc(0.6rem + var(--depth) * 1rem);
    border-radius: var(--r-sm);
    text-align: left;
    font-size: var(--ui-md);
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .entry.selected {
    background: var(--hover);
    color: var(--ink-strong);
  }

  .none,
  .length {
    margin: 0;
    font-size: var(--ui-sm);
    color: var(--ink-soft);
  }

  .none {
    padding: 0.7rem 0.6rem 0.5rem;
  }

  .length {
    margin-top: 0.3rem;
    padding: 0.45rem 0.6rem 0.2rem;
    border-top: 1px solid var(--line);
    font-variant-numeric: tabular-nums;
  }

  input + .length {
    margin-top: 0;
    border-top: 0;
  }

  @media print {
    .scrim,
    .outline {
      display: none;
    }
  }
</style>
