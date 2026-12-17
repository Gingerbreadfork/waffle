<script lang="ts">
  import { getWorkspace, PAGE_WIDTHS, TEXT_SCALES } from '../lib/workspace.svelte';
  import type { Theme } from '../lib/settings';

  let { anchor }: { anchor?: HTMLElement } = $props();

  const ws = getWorkspace();
  const mod = ws.isMac ? 'Meta' : 'Control';
  const THEMES: { id: Theme | 'system'; label: string }[] = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'system', label: 'System' },
  ];

  const RADIO_STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

  let root = $state<HTMLElement>();
  // Focus has gone on to something else, so closing must not pull it back.
  let movedOn = false;

  function onpointerdown(event: PointerEvent) {
    const target = event.target as Node;
    if (!root?.contains(target) && !anchor?.contains(target)) ws.settingsOpen = false;
  }

  // The panel closes when focus goes anywhere else, by Tab or because something else opened.
  function onfocusin(event: FocusEvent) {
    const target = event.target as Node;
    if (root?.contains(target) || anchor?.contains(target)) return;
    movedOn = true;
    ws.settingsOpen = false;
  }

  // Arrow keys move through a group of radios and choose as they go.
  function onradiokey(event: KeyboardEvent) {
    const step = RADIO_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const radio = event.currentTarget as HTMLElement;
    const radios = Array.from(radio.parentElement?.querySelectorAll<HTMLElement>('[role=radio]') ?? []);
    const next = radios[(radios.indexOf(radio) + step + radios.length) % radios.length];
    next?.focus();
    next?.click();
  }

  // Focus moves into the panel and goes back to the button when it closes.
  $effect(() => {
    root?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (movedOn) return;
      if (!active || active === document.body || root?.contains(active)) anchor?.focus({ preventScroll: true });
    };
  });
</script>

<svelte:window {onpointerdown} {onfocusin} />

{#snippet segments<T extends string>(id: string, label: string, options: { id: T; label: string }[], chosen: T, choose: (id: T) => void)}
  <div class="row stacked">
    <span {id}>{label}</span>
    <div
      class="seg"
      role="radiogroup"
      aria-labelledby={id}
      style:--i={options.findIndex((o) => o.id === chosen)}
      style:--n={options.length}
    >
      <span class="thumb" aria-hidden="true"></span>
      {#each options as option (option.id)}
        <button
          role="radio"
          aria-checked={option.id === chosen}
          tabindex={option.id === chosen ? 0 : -1}
          onkeydown={onradiokey}
          onclick={() => choose(option.id)}>{option.label}</button
        >
      {/each}
    </div>
  </div>
{/snippet}

<div class="panel" role="dialog" aria-label="Text and theme" tabindex="-1" bind:this={root}>
  <div class="row" role="group" aria-labelledby="set-size">
    <span id="set-size">Text size</span>
    <div class="stepper">
      <button
        aria-label="Smaller text"
        aria-keyshortcuts="{mod}+-"
        data-tip="Smaller"
        data-key="{ws.modKey} −"
        disabled={ws.textScale === TEXT_SCALES[0]}
        onclick={() => ws.stepTextScale(-1)}>A<span aria-hidden="true">−</span></button
      >
      <button
        class="value"
        aria-label="Text size {Math.round(ws.textScale * 100)}%. Reset"
        aria-keyshortcuts="{mod}+0"
        data-tip="Reset"
        data-key="{ws.modKey} 0"
        onclick={() => ws.stepTextScale(0)}>{Math.round(ws.textScale * 100)}%</button
      >
      <button
        aria-label="Larger text"
        aria-keyshortcuts="{mod}+Plus"
        data-tip="Larger"
        data-key="{ws.modKey} +"
        disabled={ws.textScale === TEXT_SCALES.at(-1)}
        onclick={() => ws.stepTextScale(1)}>A<span aria-hidden="true">+</span></button
      >
    </div>
  </div>
  {@render segments('set-width', 'Page width', PAGE_WIDTHS, ws.pageWidth, (id) => ws.setPageWidth(id))}
  {@render segments('set-theme', 'Theme', THEMES, ws.themeChoice, (id) => ws.setThemeChoice(id))}
  <hr />
  <button class="row check" role="switch" aria-checked={ws.spellcheck} onclick={() => ws.toggleSpellcheck()}>
    Check spelling<span class="switch" aria-hidden="true"></span>
  </button>
</div>

<style>
  .panel {
    position: absolute;
    top: calc(100% + 14px);
    /* Lines up with the last button in the bar, so it stays inside a narrow window. */
    right: calc(-32px - 0.4rem);
    z-index: 40;
    width: 272px;
    max-width: calc(100vw - 16px);
    padding: 0.5rem;
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    box-shadow:
      0 12px 32px rgb(var(--shadow) / 0.18),
      0 2px 6px rgb(var(--shadow) / 0.08);
    font-size: var(--ui-md);
    color: var(--ink);
    transform-origin: calc(100% - 3.25rem) top;
    animation: panel-in 0.16s var(--ease-out);
  }

  @keyframes panel-in {
    from {
      opacity: 0;
      transform: scale(0.96) translateY(-4px);
    }
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    min-height: 36px;
    padding: 0.25rem 0.4rem;
  }

  .row.stacked {
    flex-direction: column;
    align-items: stretch;
    gap: 0.4rem;
    padding-top: 0.4rem;
    padding-bottom: 0.5rem;
  }

  .stepper,
  .seg {
    padding: 2px;
    background: var(--bg-chrome);
    border-radius: 8px;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--line) 80%, transparent);
  }

  .stepper {
    display: flex;
  }

  .stepper button {
    height: 28px;
    min-width: 36px;
    padding: 0 0.4rem;
    border-radius: 6px;
    font-size: var(--ui-md);
    font-weight: 600;
    color: var(--ink);
    transition:
      color 0.15s,
      background-color 0.15s;
  }

  .stepper .value {
    min-width: 52px;
    font-size: var(--ui-sm);
    font-weight: 540;
    font-variant-numeric: tabular-nums;
    color: var(--ink-soft);
  }

  .stepper button:hover:not(:disabled) {
    color: var(--ink-strong);
    background: var(--hover);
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
  }

  .thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: calc((100% - 4px) / var(--n));
    height: calc(100% - 4px);
    border-radius: 6px;
    background: var(--thumb);
    box-shadow:
      0 0 0 1px color-mix(in oklab, var(--line) 60%, transparent),
      0 1px 2px rgb(var(--shadow) / 0.16);
    transform: translateX(calc(var(--i) * 100%));
    transition: transform 0.2s ease;
  }

  .seg button {
    position: relative;
    z-index: 1;
    height: 28px;
    border-radius: 6px;
    font-size: var(--ui-sm);
    font-weight: 560;
    color: var(--ink-soft);
    transition: color 0.2s;
  }

  .seg button:hover:not([aria-checked='true']) {
    color: var(--ink);
  }

  .seg button[aria-checked='true'] {
    color: var(--ink-strong);
  }

  hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 0.3rem 0.15rem;
  }

  .check {
    border-radius: var(--r-sm);
    font-size: var(--ui-md);
    text-align: left;
  }

  .check:hover {
    background: var(--hover);
  }

  .switch {
    position: relative;
    flex: none;
    width: 32px;
    height: 18px;
    border-radius: 9px;
    box-shadow: inset 0 0 0 1.5px var(--line-control);
    transition:
      background-color 0.2s,
      box-shadow 0.2s;
  }

  .switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--line-control);
    transition:
      transform 0.2s ease,
      background-color 0.2s;
  }

  .check[aria-checked='true'] .switch {
    background: var(--ink);
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }

  .check[aria-checked='true'] .switch::after {
    background: var(--thumb);
    transform: translateX(14px);
  }

  /* The panel takes focus when it opens; its own edge is enough to show where focus is. */
  .panel:focus-visible {
    outline: none;
  }

  @media print {
    .panel {
      display: none;
    }
  }
</style>
