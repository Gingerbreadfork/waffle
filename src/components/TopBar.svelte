<script lang="ts">
  import { getWorkspace, BAR_INSET } from '../lib/workspace.svelte';
  import { dirName } from '../lib/files';
  import Menu from './Menu.svelte';
  import Settings from './Settings.svelte';

  const ws = getWorkspace();
  const mod = ws.isMac ? 'Meta' : 'Control';
  const editInPlace = ws.isMac ? '⌘-double-click' : 'Ctrl+double-click';

  let bar = $state<HTMLElement>();
  let settingsButton = $state<HTMLButtonElement>();
  // The pointer is at the top edge of the window, or over the bar while it shows.
  let peeking = $state(false);
  // Something in the bar shows a focus ring.
  let focused = $state(false);

  const blank = $derived(!ws.current?.content.trim());
  const folder = $derived(ws.current?.path ? shortDir(dirName(ws.current.path)) : '');
  const unsaved = $derived(ws.storageFailed ? 'Changes are not being kept' : ws.dirty ? 'Changes not yet saved to the file' : '');
  const somethingOpen = $derived(ws.menuOpen || ws.settingsOpen || ws.shelfOpen || ws.outlineOpen || ws.findOpen || ws.shortcutsOpen);
  // The reading room slides the bar out of view; focus mode fades it while typing.
  const away = $derived(ws.barHidden && ws.mode === 'read' && !somethingOpen && !peeking && !focused);
  const quiet = $derived(ws.chromeQuiet && ws.focus && ws.mode === 'write' && !ws.menuOpen && !ws.settingsOpen && !focused);

  // Shows a folder inside the home directory as ~/folder.
  function shortDir(dir: string): string {
    return dir.replace(/^(?:\/home\/[^/]+|\/Users\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)(?=$|[\\/])/, '~');
  }

  function onpointermove(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    peeking = event.clientY <= (away ? 8 : BAR_INSET + 8);
  }

  function onpointerout(event: PointerEvent) {
    if (!event.relatedTarget) peeking = false;
  }

  function onfocusin(event: FocusEvent) {
    focused = (event.target as Element).matches(':focus-visible');
  }

  function onfocusout(event: FocusEvent) {
    if (!bar?.contains(event.relatedTarget as Node | null)) focused = false;
  }

  function toggleSettings() {
    ws.menuOpen = false;
    ws.settingsOpen = !ws.settingsOpen;
  }

  function toggleMenu() {
    ws.settingsOpen = false;
    ws.menuOpen = !ws.menuOpen;
  }

  // Focus does not stay on a button that has left the screen.
  $effect(() => {
    if (away && bar?.contains(document.activeElement)) ws.reader?.focus();
  });
</script>

<svelte:window {onpointermove} {onpointerout} />

<header class={['bar', { mac: ws.isMac && ws.native, away, quiet }]} data-tauri-drag-region bind:this={bar} {onfocusin} {onfocusout}>
  <div class="side left">
    <button
      class="icon-btn"
      aria-label="Documents"
      aria-expanded={ws.shelfOpen}
      aria-keyshortcuts={mod + '+\\'}
      data-tip="Documents"
      data-key={ws.modKey + ' \\'}
      onclick={() => (ws.shelfOpen = !ws.shelfOpen)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5.5h14M3 10h14M3 14.5h9" /></svg>
    </button>
    <svg class="mark" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="6" class="base" />
      <g class="pockets">
        <rect x="5" y="5" width="4" height="4" rx="1" /><rect x="10" y="5" width="4" height="4" rx="1" /><rect x="15" y="5" width="4" height="4" rx="1" />
        <rect x="5" y="10" width="4" height="4" rx="1" /><rect x="10" y="10" width="4" height="4" rx="1" /><rect x="15" y="10" width="4" height="4" rx="1" />
        <rect x="5" y="15" width="4" height="4" rx="1" /><rect x="10" y="15" width="4" height="4" rx="1" /><rect x="15" y="15" width="4" height="4" rx="1" />
      </g>
    </svg>
    {#if ws.current}
      <button
        class="title"
        aria-label="{ws.current.title}. Go to heading"
        aria-haspopup="dialog"
        aria-expanded={ws.outlineOpen}
        aria-keyshortcuts="{mod}+Shift+O"
        data-tip="Go to heading"
        data-key="{ws.modKey} ⇧ O"
        onclick={() => (ws.outlineOpen = !ws.outlineOpen)}
      >
        <span class="title-text">{ws.current.title}</span>
        <svg class="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5L8 10l3.5-3.5" /></svg>
      </button>
    {/if}
    {#if unsaved}
      <span class="dirty" role="img" aria-label={unsaved} data-tip={unsaved}></span>
    {/if}
    {#if ws.current?.path}
      <span class="file" title={ws.current.path}>
        {ws.current.fileName}
        <span class="file-dir">in {folder}</span>
      </span>
    {/if}
  </div>

  <div class="side right">
    <div class={['mode', { write: ws.mode === 'write' }]} role="group" aria-label="Room">
      <span class="thumb" aria-hidden="true"></span>
      <button
        class="mode-btn"
        aria-pressed={ws.mode === 'read'}
        aria-disabled={blank}
        aria-keyshortcuts="{mod}+E"
        data-tip={blank ? 'Nothing to read yet' : 'Read'}
        data-key={blank ? undefined : `${ws.modKey} E`}
        onclick={() => ws.setMode('read')}
      >
        <svg class="mode-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 5.6c-1.7-1-3.7-1.4-6-1.1v10c2.3-.3 4.3.1 6 1.1 1.7-1 3.7-1.4 6-1.1v-10c-2.3-.3-4.3.1-6 1.1zM10 5.6v10" />
        </svg>
        <span class="mode-label">Read</span>
      </button>
      <button
        class="mode-btn"
        aria-pressed={ws.mode === 'write'}
        aria-keyshortcuts="{mod}+E"
        data-tip="Write, or {editInPlace} a paragraph to edit it in place"
        data-key="{ws.modKey} E"
        onclick={() => ws.setMode('write')}
      >
        <svg class="mode-icon" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 16l.8-3.5 8.6-8.6a1.5 1.5 0 0 1 2.1 0l.6.6a1.5 1.5 0 0 1 0 2.1l-8.6 8.6L4 16zM12.2 5.1l2.7 2.7" />
        </svg>
        <span class="mode-label">Write</span>
      </button>
    </div>
    <div class="anchor">
      <button
        class="icon-btn aa"
        aria-label="Text and theme"
        aria-haspopup="dialog"
        aria-expanded={ws.settingsOpen}
        data-tip="Text and theme"
        bind:this={settingsButton}
        onclick={toggleSettings}>Aa</button
      >
      {#if ws.settingsOpen}
        <Settings anchor={settingsButton} />
      {/if}
    </div>
    <button
      class="icon-btn"
      aria-label={ws.updateVersion ? 'More, update ready' : 'More'}
      aria-haspopup="menu"
      aria-expanded={ws.menuOpen}
      data-tip={ws.updateVersion ? 'Update ready' : 'More'}
      data-menu-toggle
      onclick={toggleMenu}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="4.5" r="1.4" class="dot" /><circle cx="10" cy="10" r="1.4" class="dot" /><circle cx="10" cy="15.5" r="1.4" class="dot" />
      </svg>
      {#if ws.updateVersion}
        <span class="badge" aria-hidden="true"></span>
      {/if}
    </button>
    {#if ws.menuOpen}
      <Menu />
    {/if}
  </div>
</header>

<div class={['progress', { away, hidden: ws.mode !== 'read' }]} style:--p={ws.progress} aria-hidden="true"></div>

<style>
  .bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: var(--bar-h);
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0 0.75rem 0 0.5rem;
    background: var(--bg);
    border-bottom: 1px solid color-mix(in oklab, var(--line) 70%, transparent);
    user-select: none;
    transition:
      transform var(--dur) var(--ease-out),
      opacity 0.3s;
  }

  .bar.away {
    transform: translateY(-100%);
    pointer-events: none;
  }

  .bar.quiet {
    opacity: 0;
    pointer-events: none;
  }

  /* Leave room for the traffic lights when the macOS title bar is overlaid */
  .bar.mac {
    padding-left: 78px;
  }

  .side {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .left {
    flex: 1 1 auto;
  }

  .right {
    position: relative;
    flex: none;
  }

  .anchor {
    position: relative;
    display: flex;
  }

  .aa {
    font-size: var(--ui-lg);
    font-weight: 620;
    letter-spacing: -0.01em;
  }

  .mark {
    width: 22px;
    height: 22px;
    margin: 0 0.15rem;
    flex: none;
  }

  .base {
    fill: var(--golden);
  }

  .pockets rect {
    fill: var(--toasted);
  }

  .title {
    display: inline-flex;
    align-items: center;
    gap: 0.1rem;
    min-width: 2.5rem;
    height: 32px;
    padding: 0 0.25rem 0 0.5rem;
    border-radius: var(--r-sm);
    font-size: var(--ui-lg);
    color: var(--ink);
    transition:
      background-color 0.15s,
      color 0.15s;
  }

  .title:hover,
  .title:focus-visible,
  .title[aria-expanded='true'] {
    background: var(--hover);
    color: var(--ink-strong);
  }

  .title-text {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .chevron {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0;
    transition: opacity 0.15s;
  }

  .title:hover .chevron,
  .title:focus-visible .chevron,
  .title[aria-expanded='true'] .chevron {
    opacity: 1;
  }

  @media (hover: none) {
    .chevron {
      opacity: 1;
    }
  }

  .dirty {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--berry);
    flex: none;
  }

  /* The file gives up its room before the title does. */
  .file {
    flex: 0 1000 auto;
    min-width: 0;
    margin-left: 0.25rem;
    font-size: var(--ui-sm);
    color: var(--ink-soft);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .badge {
    position: absolute;
    top: 5px;
    right: 6px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ink-strong);
    box-shadow: 0 0 0 2px var(--bg);
  }

  /* Read and Write: two segments with a raised surface under the room you are in */

  .mode {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 2px;
    margin-right: 0.2rem;
    background: var(--bg-chrome);
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--line) 80%, transparent);
  }

  .thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: calc(50% - 2px);
    height: calc(100% - 4px);
    border-radius: 6px;
    background: var(--thumb);
    box-shadow:
      0 0 0 1px color-mix(in oklab, var(--line) 60%, transparent),
      0 1px 2px rgb(var(--shadow) / 0.16);
    transition: transform 0.2s ease;
  }

  .mode.write .thumb {
    transform: translateX(100%);
  }

  .mode-btn {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 60px;
    height: 28px;
    padding: 0 0.8rem;
    border-radius: 6px;
    font-size: var(--ui-md);
    font-weight: 580;
    color: var(--ink-soft);
    transition: color 0.2s;
  }

  .mode-btn[aria-pressed='true'] {
    color: var(--ink-strong);
  }

  .mode-btn:hover:not([aria-pressed='true'], [aria-disabled='true']) {
    color: var(--ink);
  }

  .mode-btn[aria-disabled='true'] {
    color: color-mix(in oklab, var(--ink-soft) 50%, transparent);
    cursor: default;
  }

  .mode-icon {
    display: none;
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Sits at the bar's lower edge, and at the top of the window once the bar has gone. */
  .progress {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 21;
    width: 100%;
    height: 2px;
    background: var(--here);
    transform-origin: left;
    translate: 0 calc(var(--bar-h) - 2px);
    scale: var(--p, 0) 1;
    pointer-events: none;
    transition:
      translate var(--dur) var(--ease-out),
      opacity 0.2s;
  }

  .progress.away {
    translate: 0 0;
  }

  .progress.hidden {
    opacity: 0;
  }

  @media (max-width: 860px) {
    .file-dir {
      display: none;
    }
  }

  /* The switch drops to icons so the title keeps its room. */
  @media (max-width: 600px) {
    .bar {
      gap: 0.5rem;
    }

    .file {
      display: none;
    }

    .mode-btn {
      min-width: 36px;
      padding: 0;
    }

    .mode-icon {
      display: block;
    }

    .mode-label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }

  @media print {
    .progress {
      display: none;
    }
  }
</style>
