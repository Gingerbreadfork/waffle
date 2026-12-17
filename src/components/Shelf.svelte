<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { getWorkspace } from '../lib/workspace.svelte';
  import { baseName, shortDir } from '../lib/files';
  import { settings } from '../lib/settings';
  import { toasts } from '../lib/toasts.svelte';
  import { dayLabel, groupByDate } from '../lib/time';
  import type { WaffleDoc } from '../lib/types';

  const ws = getWorkspace();
  // A wide window leaves the page undimmed beside the drawer.
  const wide = new MediaQuery('min-width: 900px');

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
  // Days are counted from when the drawer last opened, and stay put while it slides away.
  let opened = Date.now();
  const now = $derived.by(() => {
    if (ws.shelfOpen) opened = Date.now();
    return opened;
  });
  const groups = $derived(groupByDate(shown, (doc) => doc.updatedAt, now));

  const recent = $derived(ws.native ? ws.recentFiles.filter((path) => !ws.docs.some((doc) => doc.path === path)) : []);
  let recentOpen = $state(settings.get('recentOpen', false));

  let shelf = $state<HTMLElement>();
  let search = $state<HTMLInputElement>();
  let returnTo: HTMLElement | null = null;

  // Focus moves into the drawer while it is open and goes back to where it was after.
  $effect(() => {
    if (ws.shelfOpen) {
      returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      search?.focus({ preventScroll: true });
      // Untracked, so a change to the list does not pull focus back to the filter.
      untrack(() => void ws.checkFiles());
    } else if (returnTo) {
      const active = document.activeElement;
      if (!active || active === document.body || shelf?.contains(active)) returnTo.focus({ preventScroll: true });
      returnTo = null;
    }
  });

  // The filter and every row the arrow keys walk, top to bottom.
  function stops(): HTMLElement[] {
    return Array.from(shelf?.querySelectorAll<HTMLElement>('[data-stop]') ?? []);
  }

  function rowOf(id: string): HTMLElement | null {
    return shelf?.querySelector<HTMLElement>(`[data-row="${id}"]`) ?? null;
  }

  function toggleRecent() {
    recentOpen = !recentOpen;
    settings.set('recentOpen', recentOpen);
  }

  function clearRecent() {
    ws.forgetRecentFiles();
    search?.focus({ preventScroll: true });
  }

  // Removes a document and moves focus to the row that takes its place.
  async function removeRow(id: string, action: () => Promise<void>) {
    const rows = () => Array.from(shelf?.querySelectorAll<HTMLElement>('[data-row]') ?? []);
    const index = rows().findIndex((row) => row.dataset.row === id);
    confirmId = null;
    // Held on the drawer meanwhile, so the keyboard stays inside it.
    shelf?.focus({ preventScroll: true });
    await action();
    await tick();
    if (!ws.shelfOpen || document.activeElement !== shelf) return;
    const left = rows();
    const next = (left[index] ?? left.at(-1))?.querySelector<HTMLElement>('[data-stop]');
    (next ?? search)?.focus({ preventScroll: true });
  }

  // A file with unsaved changes is asked about first. Anything else goes at once and can be undone.
  async function remove(doc: WaffleDoc) {
    if (!ws.isUnsaved(doc)) return removeRow(doc.id, () => ws.deleteDoc(doc.id));
    confirmId = doc.id;
    await tick();
    rowOf(doc.id)?.querySelector<HTMLElement>('button')?.focus();
  }

  async function keep(id: string) {
    confirmId = null;
    await tick();
    rowOf(id)?.querySelector<HTMLElement>('[data-stop]')?.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (!shelf) return;
    const target = event.target as HTMLElement;

    // Escape closes an open question before it closes the drawer.
    if (event.key === 'Escape' && confirmId) {
      event.stopPropagation();
      void keep(confirmId);
      return;
    }

    // Undo takes back the last removal, unless the filter has typing of its own to undo.
    const mod = ws.isMac ? event.metaKey : event.ctrlKey;
    if (mod && !event.shiftKey && event.key.toLowerCase() === 'z' && !(target === search && filter)) {
      // With nothing to bring back the key is still taken, so it never undoes typing in the editor behind.
      if (target !== search) event.preventDefault();
      const undo = toasts.items.filter((toast) => !toast.leaving && toast.action?.label === 'Undo').at(-1);
      if (!undo) return;
      event.preventDefault();
      toasts.act(undo.id);
      return;
    }

    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const stop = target.closest<HTMLElement>('[data-stop]') ?? target.closest('[data-row]')?.querySelector<HTMLElement>('[data-stop]');
    if (!stop) return;
    const row = stop !== search;

    // Enter in the filter opens the first match.
    if (event.key === 'Enter' && !row) {
      event.preventDefault();
      if (shown[0]) void ws.openDoc(shown[0].id);
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && row) {
      const doc = ws.docs.find((d) => d.id === stop.dataset.doc);
      if (!doc) return;
      event.preventDefault();
      void remove(doc);
      return;
    }

    // Home and End are left to the caret while typing in the filter.
    const all = stops();
    const index = all.indexOf(stop);
    let next: HTMLElement | undefined;
    if (event.key === 'ArrowDown') next = all[index + 1];
    else if (event.key === 'ArrowUp') next = all[index - 1];
    else if (event.key === 'Home' && row) next = all[1];
    else if (event.key === 'End' && row) next = all.at(-1);
    else return;
    event.preventDefault();
    next?.focus();
  }

  // Tab goes round the drawer and any toast, which may hold an Undo, and nowhere else.
  function ontab(event: KeyboardEvent) {
    if (event.key !== 'Tab' || !ws.shelfOpen || !shelf) return;
    const ring = [
      ...shelf.querySelectorAll<HTMLElement>('button:not(:disabled), input'),
      ...document.querySelectorAll<HTMLElement>('.toast-host button'),
    ];
    const active = document.activeElement as HTMLElement;
    const at = ring.indexOf(active);
    // Focus held by something else that opened over the drawer is left alone.
    if (at < 0 && active !== shelf && active !== document.body) return;
    event.preventDefault();
    const step = event.shiftKey ? -1 : 1;
    ring[at < 0 ? (step > 0 ? 0 : ring.length - 1) : (at + step + ring.length) % ring.length]?.focus();
  }

  // A press that began with the drawer open, so the click that opens it is not also taken as one outside it.
  let pressedOpen = false;

  function onpress() {
    pressedOpen = ws.shelfOpen;
  }

  // With no scrim to catch it, a click on the page closes the drawer. Toasts are not the page.
  function onpageclick(event: MouseEvent) {
    if (!wide.current || !ws.shelfOpen || !pressedOpen) return;
    const path = event.composedPath();
    if (path.some((el) => el === shelf || (el instanceof Element && el.classList.contains('toast-host')))) return;
    ws.shelfOpen = false;
  }
</script>

<svelte:window onkeydown={ontab} onpointerdowncapture={onpress} onclick={onpageclick} />

{#snippet kindIcon(file: boolean)}
  <svg class="kind" viewBox="0 0 16 16" role="img" aria-label={file ? 'File' : 'Note'}>
    {#if file}
      <path d="M4 1.5h5l3 3v10H4z M9 1.5v3h3" />
    {:else}
      <path d="M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z M5.5 6h5 M5.5 8.5h5 M5.5 11h2.5" />
    {/if}
  </svg>
{/snippet}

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
    <button class="icon-btn" aria-label="Close" aria-keyshortcuts="Escape" data-tip="Close" data-key="Esc" onclick={() => (ws.shelfOpen = false)}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>
    </button>
  </div>

  <div class="actions">
    <button class="btn btn-primary" aria-keyshortcuts={ws.isMac ? 'Meta+N' : 'Control+N'} onclick={() => ws.newDoc()}>New document</button>
    <button class="btn" aria-keyshortcuts={ws.isMac ? 'Meta+O' : 'Control+O'} onclick={() => ws.openFile()}>Open file</button>
  </div>

  <label class="search">
    <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5" /><path d="M12.2 12.2l4.3 4.3" /></svg>
    <input
      bind:this={search}
      bind:value={filter}
      data-stop
      type="text"
      placeholder="Filter documents"
      aria-label="Filter documents"
      spellcheck="false"
      autocomplete="off"
    />
  </label>

  <div class="list">
    {#if !shown.length}
      <p class="empty">No documents match.</p>
    {/if}
    {#each groups as group (group.id)}
      <section aria-labelledby="shelf-{group.id}">
        <h3 id="shelf-{group.id}">{group.label}</h3>
        <ul role="list">
          {#each group.items as doc (doc.id)}
            {@const day = dayLabel(doc.updatedAt, now)}
            {@const missing = !!doc.path && ws.missingFiles.has(doc.path)}
            {@const unsaved = ws.isUnsaved(doc)}
            <li class={['row', { active: doc.id === ws.current?.id }]} data-row={doc.id}>
              {#if confirmId === doc.id}
                <div class="confirm">
                  <p>{doc.fileName} has unsaved changes. Removing it from the list loses them.</p>
                  <div class="confirm-actions">
                    <button class="btn btn-primary" onclick={() => removeRow(doc.id, () => ws.saveAndRemove(doc.id))}>Save and remove</button>
                    <button class="btn btn-danger" onclick={() => removeRow(doc.id, () => ws.deleteDoc(doc.id))}>Discard</button>
                    <button class="btn" onclick={() => keep(doc.id)}>Keep</button>
                  </div>
                </div>
              {:else}
                <button class="item" data-stop data-doc={doc.id} aria-current={doc.id === ws.current?.id} onclick={() => ws.openDoc(doc.id)}>
                  {@render kindIcon(!!doc.path)}
                  <span class="text">
                    <span class="title">{doc.title}</span>
                    {#if doc.snippet}
                      <span class="snippet">{doc.snippet}</span>
                    {/if}
                    {#if doc.path || day || unsaved}
                      <span class="meta">
                        {#if doc.path}
                          <span class="file" title={doc.path}>{doc.fileName}</span>
                        {/if}
                        {#if day}
                          <span class="day">{day}</span>
                        {/if}
                        {#if missing}
                          <span class="flag">File missing</span>
                        {:else if unsaved}
                          <span class="flag">Unsaved</span>
                        {/if}
                      </span>
                    {/if}
                  </span>
                </button>
                <button
                  class="del"
                  aria-label={doc.path ? `Remove ${doc.title} from the list` : `Delete ${doc.title}`}
                  aria-keyshortcuts="Delete"
                  data-tip={doc.path ? 'Remove from list' : 'Delete note'}
                  data-key="Del"
                  onclick={() => remove(doc)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    {#if doc.path}
                      <circle cx="8" cy="8" r="5.5" /><path d="M5.5 8h5" />
                    {:else}
                      <path d="M2.75 4.5h10.5 M6.25 4.5V2.75h3.5V4.5 M4.25 4.5l.6 8.75h6.3l.6-8.75 M6.75 7v3.75 M9.25 7v3.75" />
                    {/if}
                  </svg>
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>

  {#if recent.length}
    <section class="recent" aria-label="Recent files">
      <div class="recent-head">
        <button class="disclose" data-stop aria-expanded={recentOpen} aria-controls="shelf-recent" onclick={toggleRecent}>
          <svg class={['chevron', { open: recentOpen }]} viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>
          Recent files
        </button>
        {#if recentOpen}
          <button class="quiet" aria-label="Clear recent files" onclick={clearRecent}>Clear</button>
        {/if}
      </div>
      {#if recentOpen}
        <ul id="shelf-recent" role="list">
          {#each recent as path (path)}
            <li>
              <button class="recent-file" data-stop title={path} onclick={() => ws.openPath(path)}>
                {@render kindIcon(true)}
                <span class="recent-name">{baseName(path)}</span>
                <span class="recent-dir">{shortDir(path)}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if ws.native}
    <div class="foot">
      <button class="quiet" onclick={() => ws.exportAll()}>Export all documents…</button>
    </div>
  {/if}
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

  @media (min-width: 900px) {
    .scrim {
      display: none;
    }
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
    box-shadow: 8px 0 32px rgb(var(--shadow) / 0.14);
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

  /* The drawer itself only holds focus for a moment while a row is removed. */
  .shelf:focus {
    outline: none;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.6rem 0.6rem 0.35rem 1.1rem;
  }

  h2 {
    margin: 0;
    font-size: var(--ui-lg);
    font-weight: 640;
    color: var(--ink-strong);
  }

  .actions {
    display: flex;
    gap: 0.5rem;
    padding: 0.25rem 1rem 0.85rem;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin: 0 1rem 0.5rem;
    padding: 0 0.65rem;
    height: 34px;
    border: 1px solid var(--line-control);
    border-radius: var(--r-md);
    background: var(--bg);
    transition:
      border-color 0.15s,
      box-shadow 0.15s;
  }

  /* The field's own border thickens in place of a ring around the input inside it. */
  .search:focus-within {
    border-color: var(--ring);
    box-shadow: 0 0 0 1px var(--ring);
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
    font-size: var(--ui-lg);
    outline: none;
  }

  .search input::placeholder {
    color: var(--ink-soft);
  }

  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 0.5rem 0.75rem;
  }

  .empty {
    margin: 0.5rem 0.6rem;
    font-size: var(--ui-md);
    color: var(--ink-soft);
  }

  section + section {
    margin-top: 0.4rem;
  }

  h3 {
    margin: 0;
    padding: 0.5rem 0.6rem 0.2rem;
    font-size: var(--ui-sm);
    font-weight: 560;
    letter-spacing: 0.01em;
    color: var(--ink-soft);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .row {
    position: relative;
    border-radius: var(--r-md);
    transition: background-color 0.15s;
  }

  .row:hover {
    background: var(--hover);
  }

  .row.active::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.6rem;
    bottom: 0.6rem;
    width: 2px;
    border-radius: 1px;
    background: var(--here);
  }

  .item {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    width: 100%;
    text-align: left;
    padding: 0.5rem 0.6rem;
    border-radius: var(--r-md);
  }

  .kind {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: var(--ink-soft);
    stroke-width: 1.3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .item .kind {
    margin-top: 0.16rem;
  }

  .text {
    flex: 1;
    min-width: 0;
  }

  .title,
  .snippet {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .title {
    font-size: var(--ui-lg);
    font-weight: 600;
    color: var(--ink-strong);
  }

  .snippet {
    font-size: var(--ui-md);
    color: var(--ink-soft);
  }

  .meta {
    display: flex;
    align-items: center;
    margin-top: 0.15rem;
    font-size: var(--ui-sm);
    color: var(--ink-soft);
    white-space: nowrap;
  }

  .meta > span + span::before {
    content: '·';
    margin: 0 0.4rem;
    color: var(--ink-soft);
  }

  .file {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .day,
  .flag {
    flex: none;
  }

  .flag {
    color: var(--berry);
  }

  .del {
    position: absolute;
    top: 0.3rem;
    right: 0.35rem;
    width: 28px;
    height: 28px;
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

  .del:hover {
    background: color-mix(in oklab, var(--ink) 10%, transparent);
    color: var(--ink-strong);
  }

  .del svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* The title gives up room for the control only while the control shows. */
  .row:hover .del,
  .row:has(:focus-visible) .del {
    opacity: 1;
  }

  .row:hover .title,
  .row:has(:focus-visible) .title {
    padding-right: 1.7rem;
  }

  @media (hover: none) {
    .del {
      opacity: 1;
    }

    .title {
      padding-right: 1.7rem;
    }
  }

  .confirm {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.6rem;
    border-radius: var(--r-md);
    background: color-mix(in oklab, var(--berry) 9%, transparent);
    font-size: var(--ui-md);
    color: var(--ink);
    line-height: 1.4;
  }

  .confirm p {
    margin: 0;
    overflow-wrap: anywhere;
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

  .recent {
    padding: 0.35rem 0.5rem;
    border-top: 1px solid var(--line);
  }

  .recent-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .disclose,
  .quiet {
    display: inline-flex;
    align-items: center;
    height: 28px;
    border-radius: var(--r-sm);
    font-size: var(--ui-sm);
    font-weight: 560;
    letter-spacing: 0.01em;
    color: var(--ink-soft);
    transition:
      background-color 0.15s,
      color 0.15s;
  }

  .disclose {
    gap: 0.25rem;
    padding: 0 0.6rem 0 0.3rem;
  }

  .quiet {
    padding: 0 0.6rem;
  }

  .disclose:hover,
  .quiet:hover {
    background: var(--hover);
    color: var(--ink-strong);
  }

  .chevron {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 0.15s var(--ease-out);
  }

  .chevron.open {
    transform: rotate(90deg);
  }

  .recent ul {
    max-height: min(11rem, 30vh);
    overflow-y: auto;
  }

  .recent-file {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    height: 30px;
    padding: 0 0.6rem;
    border-radius: var(--r-sm);
    text-align: left;
    white-space: nowrap;
    transition: background-color 0.15s;
  }

  .recent-file:hover {
    background: var(--hover);
  }

  .recent-name {
    flex: 0 1 auto;
    min-width: 3rem;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--ui-md);
    color: var(--ink);
  }

  .recent-dir {
    flex: 1 1 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--ui-sm);
    color: var(--ink-soft);
  }

  .foot {
    padding: 0.35rem 0.5rem;
    border-top: 1px solid var(--line);
  }
</style>
