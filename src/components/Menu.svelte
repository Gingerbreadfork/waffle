<script lang="ts">
  import { getWorkspace, PAGE_WIDTHS, TEXT_SCALES } from '../lib/workspace.svelte';
  import { baseName, dirName } from '../lib/files';

  const ws = getWorkspace();
  let root = $state<HTMLElement>();
  let confirming = $state(false);
  let showRecent = $state(false);
  const recent = $derived(ws.recentFiles.filter((path) => path !== ws.current?.path).slice(0, 8));

  const widthIndex = $derived(PAGE_WIDTHS.findIndex((w) => w.id === ws.pageWidth));
  const THEMES = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'system', label: 'System' },
  ] as const;
  const themeIndex = $derived(THEMES.findIndex((t) => t.id === ws.themeChoice));

  function run(action: () => unknown) {
    ws.menuOpen = false;
    void action();
  }

  function onpointerdown(event: PointerEvent) {
    const target = event.target as Element;
    if (root && !root.contains(target) && !target.closest('[data-menu-toggle]')) ws.menuOpen = false;
  }

  function onkeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    // Left and right move between page widths; up and down skip past them.
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && target.getAttribute('role') === 'menuitemradio') {
      event.preventDefault();
      const next = event.key === 'ArrowRight' ? target.nextElementSibling : target.previousElementSibling;
      if (next instanceof HTMLButtonElement) {
        next.focus();
        next.click();
      }
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = Array.from(root?.querySelectorAll<HTMLButtonElement>('button:not([role=menuitemradio]), [aria-checked=true]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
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

<div class="menu" role="menu" tabindex="-1" bind:this={root} {onkeydown}>
  {#if ws.updateVersion}
    <button role="menuitem" class="update" onclick={() => run(() => ws.installUpdate())}>Restart to update<kbd>{ws.updateVersion}</kbd></button>
    <hr />
  {/if}
  <button role="menuitem" onclick={() => run(() => ws.newDoc())}>New document<kbd>{ws.modKey} N</kbd></button>
  <button role="menuitem" onclick={() => run(() => ws.openFile())}>Open file<kbd>{ws.modKey} O</kbd></button>
  {#if ws.native && recent.length}
    <button role="menuitem" aria-expanded={showRecent} onclick={() => (showRecent = !showRecent)}>
      Recent files<span class={['chevron', { open: showRecent }]} aria-hidden="true">›</span>
    </button>
    {#if showRecent}
      <div class="recent">
        {#each recent as path (path)}
          <button role="menuitem" title={path} onclick={() => run(() => ws.openPath(path))}>
            <span class="recent-name">{baseName(path)}</span>
            <span class="recent-dir">{dirName(path)}</span>
          </button>
        {/each}
        <button role="menuitem" class="recent-clear" onclick={() => ws.forgetRecentFiles()}>Clear the list</button>
      </div>
    {/if}
  {/if}
  {#if ws.native && ws.current?.path}
    <button role="menuitem" onclick={() => run(() => ws.revealFile())}>Show in folder</button>
  {/if}
  <button role="menuitem" onclick={() => run(() => ws.save())}>
    {ws.current?.path ? `Save to ${ws.current.fileName}` : 'Save to file'}<kbd>{ws.modKey} S</kbd>
  </button>
  <button role="menuitem" onclick={() => run(() => ws.saveAs())}>Save as<kbd>{ws.modKey} ⇧ S</kbd></button>
  <hr />
  <button role="menuitem" onclick={() => run(() => ws.find())}>Find<kbd>{ws.modKey} F</kbd></button>
  <button role="menuitem" onclick={() => run(() => ws.exportHtml())}>Export as HTML</button>
  {#if ws.native}
    <button role="menuitem" onclick={() => run(() => ws.exportAll())}>Export all documents</button>
  {/if}
  <button role="menuitem" onclick={() => run(() => ws.copyMarkdown())}>Copy Markdown</button>
  <button role="menuitem" onclick={() => run(() => ws.print())}>Print<kbd>{ws.modKey} P</kbd></button>
  <hr />
  <div class="width" role="group" aria-labelledby="width-label">
    <span id="width-label">Page width</span>
    <div class="seg" style:--i={widthIndex} style:--n={PAGE_WIDTHS.length}>
      <span class="butter" aria-hidden="true"></span>
      {#each PAGE_WIDTHS as width (width.id)}
        <button role="menuitemradio" aria-checked={width.id === ws.pageWidth} onclick={() => ws.setPageWidth(width.id)}>{width.label}</button>
      {/each}
    </div>
  </div>
  <div class="width" role="group" aria-labelledby="theme-label">
    <span id="theme-label">Theme</span>
    <div class="seg" style:--i={themeIndex} style:--n={THEMES.length}>
      <span class="butter" aria-hidden="true"></span>
      {#each THEMES as theme (theme.id)}
        <button role="menuitemradio" aria-checked={theme.id === ws.themeChoice} onclick={() => ws.setThemeChoice(theme.id)}>{theme.label}</button>
      {/each}
    </div>
  </div>
  <div class="size" role="group" aria-labelledby="size-label">
    <span id="size-label">Text size</span>
    <div class="stepper">
      <button
        role="menuitem"
        aria-label="Smaller text"
        data-tip="Smaller"
        data-key="{ws.modKey} −"
        disabled={ws.textScale === TEXT_SCALES[0]}
        onclick={() => ws.stepTextScale(-1)}>A<sub>−</sub></button
      >
      <button role="menuitem" class="value" aria-label="Reset text size" data-tip="Reset" data-key="{ws.modKey} 0" onclick={() => ws.stepTextScale(0)}
        >{Math.round(ws.textScale * 100)}%</button
      >
      <button
        role="menuitem"
        aria-label="Larger text"
        data-tip="Larger"
        data-key="{ws.modKey} +"
        data-tip-align="end"
        disabled={ws.textScale === TEXT_SCALES.at(-1)}
        onclick={() => ws.stepTextScale(1)}>A<sub>+</sub></button
      >
    </div>
  </div>
  <button role="menuitemcheckbox" class="check" aria-checked={ws.contentsEnabled} onclick={() => ws.toggleContentsEnabled()}>
    Contents<span class="switch" aria-hidden="true"></span>
  </button>
  <button role="menuitemcheckbox" class="check" aria-checked={ws.spellcheck} onclick={() => ws.toggleSpellcheck()}>
    Check spelling<span class="switch" aria-hidden="true"></span>
  </button>
  <hr />
  {#if confirming}
    {@const unsaved = !!ws.current && ws.isUnsaved(ws.current)}
    <div class="confirm">
      <span>
        {#if unsaved}
          Remove from the list? Your unsaved changes will be lost. The file stays as it was.
        {:else if ws.current?.path}
          Remove from the list? The file stays on disk.
        {:else}
          Delete for good?
        {/if}
      </span>
      <div class="confirm-actions">
        {#if unsaved}
          <button class="btn btn-primary" onclick={() => run(() => ws.saveAndRemove(ws.current!.id))}>Save and remove</button>
        {/if}
        <button class="btn btn-danger" onclick={() => run(() => ws.deleteDoc(ws.current!.id))}>
          {unsaved ? 'Discard' : ws.current?.path ? 'Remove' : 'Delete'}
        </button>
        <button class="btn" onclick={() => (confirming = false)}>Keep</button>
      </div>
    </div>
  {:else}
    <button role="menuitem" class="danger" onclick={() => (confirming = true)}>
      {ws.current?.path ? 'Remove from list' : 'Delete document'}
    </button>
  {/if}
</div>

<style>
  .menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 40;
    min-width: 268px;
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
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    padding: 0.45rem 0.65rem;
    border-radius: var(--r-sm);
    font-size: 0.8375rem;
    color: var(--ink);
    text-align: left;
  }

  .menu > button:hover,
  .menu > button:focus-visible {
    background: color-mix(in oklab, var(--golden) 14%, transparent);
    outline: none;
  }

  .menu > button.update {
    color: var(--toasted);
    font-weight: 620;
  }

  .menu > button.danger {
    color: var(--berry);
  }

  .menu > button.danger:hover,
  .menu > button.danger:focus-visible {
    background: color-mix(in oklab, var(--berry) 12%, transparent);
  }

  .chevron {
    color: var(--ink-soft);
    transition: transform 0.15s var(--ease-out);
  }

  .chevron.open {
    transform: rotate(90deg);
  }

  .recent {
    display: flex;
    flex-direction: column;
    margin: 0 0 0.2rem 0.65rem;
    padding-left: 0.35rem;
    border-left: 1px solid var(--line);
  }

  .recent button {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 0.35rem 0.5rem;
    border-radius: var(--r-sm);
    text-align: left;
    max-width: 100%;
  }

  .recent button:hover,
  .recent button:focus-visible {
    background: color-mix(in oklab, var(--golden) 14%, transparent);
    outline: none;
  }

  .recent-name {
    font-size: 0.8125rem;
    color: var(--ink);
  }

  .recent-dir,
  .recent-clear {
    font-size: 0.72rem;
    color: var(--ink-soft);
  }

  .recent-name,
  .recent-dir {
    max-width: 15rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  kbd {
    font: inherit;
    font-size: 0.72rem;
    color: var(--ink-soft);
  }

  .width {
    padding: 0.4rem 0.65rem 0.5rem;
    font-size: 0.8375rem;
    color: var(--ink);
  }

  .size {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.35rem 0.65rem 0.45rem;
    font-size: 0.8375rem;
    color: var(--ink);
  }

  .stepper {
    display: flex;
    padding: 3px;
    background: var(--bg-chrome);
    border-radius: 9px;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--line) 80%, transparent);
  }

  .stepper button {
    height: 24px;
    min-width: 32px;
    padding: 0 0.4rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 620;
    color: var(--ink-soft);
    transition:
      color 0.15s,
      background-color 0.15s;
  }

  .stepper button sub {
    font-size: 0.7em;
    vertical-align: baseline;
    margin-left: 1px;
  }

  .stepper .value {
    min-width: 46px;
    font-weight: 560;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }

  .stepper button:hover:not(:disabled),
  .stepper button:focus-visible {
    color: var(--ink-strong);
    background: color-mix(in oklab, var(--golden) 16%, transparent);
    outline: none;
  }

  .stepper button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .seg {
    position: relative;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    margin-top: 0.45rem;
    padding: 3px;
    background: var(--bg-chrome);
    border-radius: 9px;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--line) 80%, transparent);
  }

  /* The same pat of butter as the mode switch, without its bounce */
  .seg .butter {
    position: absolute;
    top: 3px;
    left: 3px;
    width: calc((100% - 6px) / var(--n));
    height: calc(100% - 6px);
    border-radius: 7px;
    background: var(--golden);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.38),
      0 1px 2px rgb(var(--shadow) / 0.28);
    transform: translateX(calc(var(--i) * 100%));
    transition: transform 0.25s var(--ease-out);
  }

  .seg button {
    position: relative;
    z-index: 1;
    height: 26px;
    border-radius: 7px;
    font-size: 0.75rem;
    font-weight: 580;
    color: var(--ink-soft);
    transition: color 0.2s;
  }

  .seg button:hover:not([aria-checked='true']) {
    color: var(--ink);
  }

  .seg button[aria-checked='true'] {
    color: #2b1a0d;
  }

  .switch {
    position: relative;
    flex: none;
    width: 28px;
    height: 16px;
    border-radius: 8px;
    background: var(--bg-chrome);
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--line) 80%, transparent);
    transition: background 0.2s;
  }

  .switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--bg-raised);
    box-shadow: 0 1px 2px rgb(var(--shadow) / 0.28);
    transition: transform 0.2s var(--ease-out);
  }

  .check[aria-checked='true'] .switch {
    background: var(--golden);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.38);
  }

  .check[aria-checked='true'] .switch::after {
    transform: translateX(12px);
  }

  hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 0.35rem 0.25rem;
  }

  .confirm {
    padding: 0.5rem 0.65rem 0.4rem;
    font-size: 0.8rem;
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
</style>
