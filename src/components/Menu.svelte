<script lang="ts">
  import { tick } from 'svelte';
  import { getWorkspace } from '../lib/workspace.svelte';

  const ws = getWorkspace();
  const mod = ws.isMac ? 'Meta' : 'Control';

  let root = $state<HTMLElement>();
  let confirming = $state(false);

  const isFile = $derived(!!ws.current?.path);

  function run(action: () => unknown) {
    ws.menuOpen = false;
    void action();
  }

  // A file with unsaved changes asks first. Anything else goes at once and can be undone.
  async function remove() {
    const doc = ws.current;
    if (!doc) return;
    if (!ws.isUnsaved(doc)) return run(() => ws.deleteDoc(doc.id));
    confirming = true;
    await tick();
    root?.querySelector<HTMLButtonElement>('.confirm button')?.focus();
  }

  function onpointerdown(event: PointerEvent) {
    const target = event.target as Element;
    if (root && !root.contains(target) && !target.closest('[data-menu-toggle]')) ws.menuOpen = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Tab') {
      event.preventDefault();
      ws.menuOpen = false;
      return;
    }
    const items = Array.from(root?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const targets: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  }

  // Focus moves into the menu and goes back to where it was when the menu closes.
  $effect(() => {
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (!active || active === document.body || root?.contains(active)) returnTo?.focus({ preventScroll: true });
    };
  });
</script>

<svelte:window {onpointerdown} />

<div class="menu" role="menu" aria-label="This document" tabindex="-1" bind:this={root} {onkeydown}>
  {#if ws.updateVersion}
    <button role="menuitem" class="update" onclick={() => run(() => ws.installUpdate())}>Restart to update<kbd>{ws.updateVersion}</kbd></button>
    <hr />
  {/if}
  {#if isFile}
    <button role="menuitem" aria-keyshortcuts="{mod}+S" onclick={() => run(() => ws.save())}>Save<kbd>{ws.modKey} S</kbd></button>
    <button role="menuitem" aria-keyshortcuts="{mod}+Shift+S" onclick={() => run(() => ws.saveAs())}>Save as…<kbd>{ws.modKey} ⇧ S</kbd></button>
    {#if ws.native}
      <button role="menuitem" onclick={() => run(() => ws.revealFile())}>Show in folder</button>
    {/if}
  {:else}
    <button role="menuitem" aria-keyshortcuts="{mod}+S" onclick={() => run(() => ws.save())}>Save as a file…<kbd>{ws.modKey} S</kbd></button>
  {/if}
  <hr />
  <button role="menuitem" onclick={() => run(() => ws.exportHtml())}>Export as HTML</button>
  <button role="menuitem" onclick={() => run(() => ws.copyMarkdown())}>Copy Markdown</button>
  <button role="menuitem" aria-keyshortcuts="{mod}+P" onclick={() => run(() => ws.print())}>Print<kbd>{ws.modKey} P</kbd></button>
  <hr />
  <button role="menuitem" aria-keyshortcuts="{mod}+/" onclick={() => run(() => (ws.shortcutsOpen = true))}>
    Keyboard shortcuts<kbd>{ws.modKey} /</kbd>
  </button>
  <hr />
  {#if confirming && ws.current}
    {@const id = ws.current.id}
    <div class="confirm">
      <span>{ws.current?.fileName} has unsaved changes. Removing it from the list loses them.</span>
      <div class="confirm-actions">
        <button class="btn btn-primary" onclick={() => run(() => ws.saveAndRemove(id))}>Save and remove</button>
        <button class="btn btn-danger" onclick={() => run(() => ws.deleteDoc(id))}>Discard</button>
        <button class="btn" onclick={() => (ws.menuOpen = false)}>Keep</button>
      </div>
    </div>
  {:else}
    <button role="menuitem" class="danger" onclick={remove}>{isFile ? 'Remove from list' : 'Delete note'}</button>
  {/if}
</div>

<style>
  .menu {
    position: absolute;
    top: calc(100% + 14px);
    right: 0;
    z-index: 40;
    min-width: 248px;
    padding: 0.35rem;
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow:
      0 12px 32px rgb(var(--shadow) / 0.18),
      0 2px 6px rgb(var(--shadow) / 0.08);
    transform-origin: top right;
    animation: menu-in 0.16s var(--ease-out);
  }

  @keyframes menu-in {
    from {
      opacity: 0;
      transform: scale(0.96) translateY(-4px);
    }
  }

  .menu > button {
    display: flex;
    width: 100%;
    min-height: 32px;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    padding: 0.3rem 0.65rem;
    border-radius: var(--r-sm);
    font-size: var(--ui-md);
    color: var(--ink);
    text-align: left;
  }

  .menu > button:hover,
  .menu > button:focus-visible {
    background: var(--hover);
  }

  .menu > button.update {
    color: var(--ink-strong);
    font-weight: 620;
  }

  .menu > button.danger {
    color: var(--berry);
  }

  kbd {
    font: inherit;
    font-size: var(--ui-sm);
    font-weight: 400;
    color: var(--ink-soft);
  }

  hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 0.35rem 0.25rem;
  }

  .confirm {
    max-width: 17rem;
    padding: 0.4rem 0.65rem;
    font-size: var(--ui-md);
    color: var(--ink);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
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

  @media print {
    .menu {
      display: none;
    }
  }
</style>
