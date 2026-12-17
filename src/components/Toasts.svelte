<script lang="ts">
  import { getWorkspace } from '../lib/workspace.svelte';
  import { toasts, type Toast } from '../lib/toasts.svelte';

  const ws = getWorkspace();

  const errors = $derived(toasts.items.filter((t) => t.error));
  const notes = $derived(toasts.items.filter((t) => !t.error));
</script>

{#snippet pill(toast: Toast)}
  <!-- Pointing at a toast only stops its clock. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class={['toast', { error: toast.error, leaving: toast.leaving }]}
    onpointerenter={() => toasts.hold(toast.id)}
    onpointerleave={() => toasts.release(toast.id)}
    onfocusin={() => toasts.hold(toast.id)}
    onfocusout={() => toasts.release(toast.id)}
  >
    {#if toast.error}
      <span class="mark" aria-hidden="true"></span>
    {/if}
    <span class="text">{toast.text}</span>
    {#if toast.action}
      <button class="action" onclick={() => toasts.act(toast.id)}>{toast.action.label}</button>
    {/if}
    {#if toast.error}
      <button class="close" aria-label="Dismiss" onclick={() => toasts.dismiss(toast.id)}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
      </button>
    {/if}
  </div>
{/snippet}

<div class={['toast-host', { raised: ws.mode === 'write' }]}>
  <div class="group" aria-live="assertive">
    {#each errors as toast (toast.id)}
      {@render pill(toast)}
    {/each}
  </div>
  <div class="group" aria-live="polite">
    {#each notes as toast (toast.id)}
      {@render pill(toast)}
    {/each}
  </div>
</div>

<style>
  .toast-host {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 18px;
    z-index: 45;
    pointer-events: none;
    transition: bottom var(--dur) var(--ease-out);
  }

  .toast-host.raised {
    bottom: calc(var(--strip-h) + 14px);
  }

  .group {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .toast {
    /* The surface is the ink, so the focus ring takes the page colour */
    --ring: var(--bg);
    display: flex;
    align-items: center;
    gap: 0.6rem;
    max-width: min(34rem, calc(100% - 2rem));
    min-height: 36px;
    margin-top: 0.4rem;
    padding: 4px 0.95rem;
    border-radius: 18px;
    background: var(--ink-strong);
    color: var(--bg);
    font-size: var(--ui-md);
    font-weight: 500;
    line-height: 1.4;
    box-shadow: 0 6px 20px rgb(var(--shadow) / 0.2);
    pointer-events: auto;
    animation: toast-in 0.22s var(--ease-out);
  }

  .toast:has(button) {
    padding-right: 4px;
  }

  .toast.leaving {
    pointer-events: none;
    animation: toast-out 0.2s var(--ease-out) forwards;
  }

  .mark {
    flex: none;
    width: 8px;
    height: 8px;
    margin-left: -0.15rem;
    border-radius: 50%;
    background: color-mix(in oklab, var(--berry) 70%, var(--bg));
  }

  .text {
    min-width: 0;
    padding: 0.25rem 0;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }

  .action,
  .close {
    flex: none;
    height: 28px;
    border-radius: 14px;
    transition: background-color 0.15s;
  }

  .action {
    padding: 0 0.75rem;
    font-weight: 620;
    background: color-mix(in oklab, var(--bg) 16%, transparent);
  }

  .close {
    width: 28px;
    display: grid;
    place-items: center;
    color: color-mix(in oklab, var(--bg) 72%, var(--ink-strong));
  }

  .action:hover {
    background: color-mix(in oklab, var(--bg) 26%, transparent);
  }

  .close:hover {
    background: color-mix(in oklab, var(--bg) 16%, transparent);
    color: var(--bg);
  }

  .close svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }

  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
  }

  @keyframes toast-out {
    to {
      opacity: 0;
      transform: translateY(6px);
    }
  }

  @media print {
    .toast-host {
      display: none;
    }
  }
</style>
