<script lang="ts">
  import { getWorkspace } from '../lib/workspace.svelte';
  import { relativeTime } from '../lib/time';

  const ws = getWorkspace();
  // A question left open is dropped whenever the drawer opens or closes.
  let confirmId = $derived.by<string | null>(() => {
    void ws.shelfOpen;
    return null;
  });
  // The filter starts empty each time the drawer opens.
  let filter = $derived.by(() => {
    void ws.shelfOpen;
    return '';
  });
  const shown = $derived.by(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return ws.sortedDocs;
    return ws.sortedDocs.filter((doc) => {
      const text = `${doc.title} ${doc.snippet} ${doc.fileName ?? ''}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  });
  // Relative times are stamped each time the drawer opens.
  const now = $derived(ws.shelfOpen ? Date.now() : 0);

  let shelf = $state<HTMLElement>();
  let search = $state<HTMLInputElement>();
  let returnTo: HTMLElement | null = null;

  // Focus moves into the drawer while it is open and goes back to where it was after.
  $effect(() => {
    if (ws.shelfOpen) {
      returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      search?.focus({ preventScroll: true });
      void ws.checkFiles();
    } else if (returnTo) {
      const active = document.activeElement;
      if (!active || active === document.body || shelf?.contains(active)) returnTo.focus({ preventScroll: true });
      returnTo = null;
    }
  });

  // Enter opens the first match and the down arrow moves into the list.
  function onsearchkey(event: KeyboardEvent) {
    if (event.key === 'Enter' && shown[0]) {
      event.preventDefault();
      void ws.openDoc(shown[0].id);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      shelf?.querySelector<HTMLElement>('.item-open')?.focus();
    }
  }

  // Tab and Shift+Tab stay inside the drawer.
  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Tab' || !shelf) return;
    const focusable = Array.from(shelf.querySelectorAll<HTMLElement>('button:not(:disabled), input'));
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
</script>

<button class={['scrim', { on: ws.shelfOpen }]} tabindex="-1" aria-label="Close documents" onclick={() => (ws.shelfOpen = false)}></button>

<div
  class={['shelf', { open: ws.shelfOpen }]}
  role="dialog"
  aria-modal="true"
  aria-label="Documents"
  tabindex="-1"
  inert={!ws.shelfOpen}
  bind:this={shelf}
  {onkeydown}
>
  <div class="head">
    <h2>Documents</h2>
    <button class="icon-btn" aria-label="Close" onclick={() => (ws.shelfOpen = false)}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
    </button>
  </div>

  <div class="actions">
    <button class="btn btn-primary" onclick={() => ws.newDoc()}>New document</button>
    <button class="btn" onclick={() => ws.openFile()}>Open file</button>
  </div>

  <label class="search">
    <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5" /><path d="M12.2 12.2l4.3 4.3" /></svg>
    <input
      bind:this={search}
      bind:value={filter}
      onkeydown={onsearchkey}
      type="text"
      placeholder="Filter documents"
      aria-label="Filter documents"
      spellcheck="false"
      autocomplete="off"
    />
  </label>

  <div class="list" role="list">
    {#if !shown.length}
      <p class="empty">No documents match.</p>
    {/if}
    {#each shown as doc (doc.id)}
      {#if confirmId === doc.id}
        {@const unsaved = ws.isUnsaved(doc)}
        <div class="confirm" role="listitem">
          <span>
            {#if unsaved}
              Remove “{doc.title}” from the list? Your unsaved changes will be lost. The file stays as it was.
            {:else if doc.path}
              Remove “{doc.title}” from the list? The file stays on disk.
            {:else}
              Delete “{doc.title}” for good?
            {/if}
          </span>
          <div class="confirm-actions">
            {#if unsaved}
              <button
                class="btn btn-primary"
                onclick={() => {
                  confirmId = null;
                  void ws.saveAndRemove(doc.id);
                }}>Save and remove</button
              >
            {/if}
            <button
              class="btn btn-danger"
              onclick={() => {
                confirmId = null;
                void ws.deleteDoc(doc.id);
              }}>{unsaved ? 'Discard' : doc.path ? 'Remove' : 'Delete'}</button
            >
            <button class="btn" onclick={() => (confirmId = null)}>Keep</button>
          </div>
        </div>
      {:else}
        <div class={['item', { active: doc.id === ws.current?.id }]} role="listitem">
          <button class="item-open" onclick={() => ws.openDoc(doc.id)}>
            <span class="item-title">{doc.title}</span>
            {#if doc.snippet}
              <span class="snippet">{doc.snippet}</span>
            {/if}
            <span class="meta">
              <span>{relativeTime(doc.updatedAt, now)}</span>
              {#if doc.fileName}
                <span class="file">
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5l3 3v10H4z M9 1.5v3h3" /></svg>
                  {doc.fileName}
                </span>
              {/if}
              {#if doc.path && ws.missingFiles.has(doc.path)}
                <span class="flag">File missing</span>
              {:else if ws.isUnsaved(doc)}
                <span class="flag">Unsaved</span>
              {/if}
            </span>
          </button>
          <button class="del" aria-label="Delete {doc.title}" onclick={() => (confirmId = doc.id)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
          </button>
        </div>
      {/if}
    {/each}
  </div>

  <p class="note">Documents are saved as you type. Save to a file to keep a copy you can open anywhere.</p>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 30;
    background: rgb(var(--shadow) / 0.28);
    opacity: 0;
    pointer-events: none;
    cursor: default;
    transition: opacity 0.25s var(--ease-out);
  }

  .scrim.on {
    opacity: 1;
    pointer-events: auto;
  }

  .shelf {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(340px, 88vw);
    z-index: 31;
    background: var(--bg-raised);
    border-right: 1px solid var(--line);
    box-shadow: 8px 0 32px rgb(var(--shadow) / 0.12);
    display: flex;
    flex-direction: column;
    transform: translateX(-100%);
    visibility: hidden;
    transition:
      transform 0.3s var(--ease-out),
      visibility 0s linear 0.3s;
  }

  .shelf.open {
    transform: none;
    visibility: visible;
    transition-delay: 0s;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.6rem 0.6rem 0.4rem 1.1rem;
  }

  h2 {
    font-family: var(--font-read);
    font-variation-settings: var(--display-axes);
    font-optical-sizing: auto;
    font-weight: 600;
    font-size: 1.4rem;
    letter-spacing: -0.01em;
    margin: 0;
    color: var(--ink-strong);
  }

  .actions {
    display: flex;
    gap: 0.5rem;
    padding: 0.25rem 1rem 0.9rem;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin: 0 1rem 0.6rem;
    padding: 0 0.65rem;
    height: 34px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--bg);
    transition: border-color 0.15s;
  }

  .search:focus-within {
    border-color: color-mix(in oklab, var(--golden) 55%, var(--line));
  }

  .search svg {
    width: 15px;
    height: 15px;
    flex: none;
    fill: none;
    stroke: var(--ink-soft);
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  .search input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 0.8125rem;
    outline: none;
  }

  .search input::placeholder {
    color: var(--ink-soft);
  }

  .empty {
    margin: 0.5rem 0.85rem;
    font-size: 0.8rem;
    color: var(--ink-soft);
  }

  .flag {
    flex: none;
    color: var(--berry);
  }

  .list {
    flex: 1;
    overflow-y: auto;
    padding: 0 0.5rem;
  }

  .item {
    position: relative;
    border-radius: var(--r-md);
    transition: background-color 0.15s;
  }

  .item:hover {
    background: color-mix(in oklab, var(--golden) 10%, transparent);
  }

  .item.active {
    background: color-mix(in oklab, var(--golden) 18%, transparent);
  }

  .item.active::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.9rem;
    bottom: 0.9rem;
    width: 3px;
    border-radius: 2px;
    background: var(--golden);
  }

  .item-open {
    display: block;
    width: 100%;
    text-align: left;
    padding: 0.6rem 2.2rem 0.6rem 0.85rem;
    border-radius: var(--r-md);
  }

  .item-title {
    display: block;
    font-weight: 600;
    color: var(--ink-strong);
    font-size: 0.875rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .snippet {
    display: block;
    color: var(--ink-soft);
    font-size: 0.78rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 0.1rem;
  }

  .meta {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    color: var(--ink-soft);
    font-size: 0.72rem;
    margin-top: 0.3rem;
  }

  .file {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linejoin: round;
    flex: none;
  }

  .del {
    position: absolute;
    top: 0.45rem;
    right: 0.45rem;
    width: 26px;
    height: 26px;
    border-radius: var(--r-sm);
    display: grid;
    place-items: center;
    color: var(--ink-soft);
    opacity: 0;
    transition:
      opacity 0.15s,
      background-color 0.15s,
      color 0.15s;
  }

  .item:hover .del,
  .del:focus-visible {
    opacity: 1;
  }

  .del:hover {
    background: color-mix(in oklab, var(--berry) 15%, transparent);
    color: var(--berry);
  }

  .del svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  .confirm {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.6rem 0.7rem 0.6rem 0.85rem;
    border-radius: var(--r-md);
    background: color-mix(in oklab, var(--berry) 10%, transparent);
    font-size: 0.8rem;
    color: var(--ink);
    line-height: 1.4;
  }

  .confirm-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .confirm .btn {
    height: 28px;
    padding: 0 0.65rem;
  }

  .note {
    font-size: 0.74rem;
    color: var(--ink-soft);
    padding: 0.75rem 1.1rem 1rem;
    margin: 0;
    border-top: 1px solid var(--line);
    line-height: 1.45;
  }
</style>
