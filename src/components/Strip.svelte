<script lang="ts">
  import { getWorkspace } from '../lib/workspace.svelte';

  const ws = getWorkspace();

  const plural = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'word' : 'words'}`;
  const quiet = $derived(ws.chromeQuiet && ws.focus && ws.mode === 'write');
</script>

<!-- Keyboard focus landing here brings the strip back, so it is never used unseen. -->
<footer class={['strip', { show: ws.mode === 'write', quiet }]} onfocusin={() => (ws.chromeQuiet = false)}>
  <div class="side counts">
    {#if ws.selectedWords > 0}
      <span>{plural(ws.selectedWords)} selected</span>
    {:else}
      <span>{plural(ws.stats.words)}</span>
      {#if ws.stats.minutes > 0}
        <span class="minutes">{ws.stats.minutes} min read</span>
      {/if}
    {/if}
  </div>
  <div class="side">
    <button class="focus" aria-pressed={ws.focus} data-tip="Dim everything except the paragraph you're in" onclick={() => ws.toggleFocus()}>
      Focus
    </button>
    {#if ws.storageFailed}
      <button class="save failed" onclick={() => ws.saveAs()}>Not saved. Save to a file</button>
    {:else}
      <span class={['save', { dirty: ws.dirty }]}>{ws.saveLabel}</span>
    {/if}
  </div>
</footer>

<style>
  .strip {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: var(--strip-h);
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0 1rem;
    font-size: var(--ui-sm);
    color: var(--ink-soft);
    font-variant-numeric: tabular-nums;
    background: var(--bg);
    border-top: 1px solid color-mix(in oklab, var(--line) 70%, transparent);
    transform: translateY(100%);
    opacity: 0;
    transition:
      transform var(--dur) var(--ease-out),
      opacity var(--dur);
  }

  .strip.show {
    transform: none;
    opacity: 1;
  }

  /* Focus mode: fades slowly while typing and comes straight back. */
  .strip.show.quiet:not(:focus-within) {
    opacity: 0;
    transition: opacity 0.9s var(--ease-out);
  }

  .side {
    display: flex;
    align-items: center;
    gap: 1rem;
    min-width: 0;
  }

  .counts {
    flex: none;
  }

  .focus {
    flex: none;
    height: 24px;
    padding: 0 0.6rem 0 0.5rem;
    border: 1px solid var(--line-control);
    border-radius: var(--r-sm);
    color: var(--ink);
    font-weight: 520;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    transition:
      background-color 0.15s,
      color 0.15s;
  }

  .focus::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 2px;
    border: 1.5px solid var(--line-control);
    transition:
      background-color 0.15s,
      border-color 0.15s;
  }

  .focus:hover {
    background: var(--hover);
    color: var(--ink-strong);
  }

  .focus[aria-pressed='true'] {
    background: var(--thumb);
    color: var(--ink-strong);
  }

  .focus[aria-pressed='true']::before {
    background: var(--here);
    border-color: var(--here);
  }

  .save {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 0.2s;
  }

  .save.dirty {
    color: var(--ink);
  }

  .save.dirty::before {
    content: '';
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: 0.4rem;
    border-radius: 50%;
    background: var(--berry);
    vertical-align: 1px;
  }

  .save.failed {
    color: var(--berry);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  @media (max-width: 460px) {
    .minutes {
      display: none;
    }
  }

  @media print {
    .strip {
      display: none;
    }
  }
</style>
