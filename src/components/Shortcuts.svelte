<script lang="ts">
  import { getWorkspace } from '../lib/workspace.svelte';

  // Each entry in keys is one way to do it: keys pressed together, with an optional gesture after them.
  interface Shortcut {
    does: string;
    keys: string[][];
    gesture?: string;
  }

  const ws = getWorkspace();
  const mod = ws.modKey;
  const shift = ws.isMac ? '⇧' : 'Shift';

  const groups: { name: string; shortcuts: Shortcut[] }[] = [
    {
      name: 'Rooms',
      shortcuts: [
        { does: 'Switch between reading and writing', keys: [[mod, 'E']] },
        { does: 'Back to reading', keys: [['Esc']] },
        { does: 'Edit a paragraph in place, while reading', keys: [[mod]], gesture: 'double-click' },
        { does: 'Go to heading', keys: [[mod, shift, 'O']] },
        { does: 'Larger text', keys: [[mod, '+']] },
        { does: 'Smaller text', keys: [[mod, '−']] },
        { does: 'Reset the text size', keys: [[mod, '0']] },
        { does: 'Keyboard shortcuts', keys: [[mod, '/']] },
      ],
    },
    {
      name: 'Find',
      shortcuts: [
        { does: 'Find in the document', keys: [[mod, 'F']] },
        { does: 'Next match', keys: [['Enter'], ['F3'], [mod, 'G']] },
        { does: 'Previous match', keys: [[shift, 'Enter'], [shift, 'F3'], [mod, shift, 'G']] },
        { does: 'Find and replace, while writing', keys: [ws.isMac ? ['⌥', mod, 'F'] : [mod, 'H']] },
        { does: 'Replace this match, from the Replace box', keys: [['Enter']] },
        { does: 'Replace every match', keys: [[mod, 'Enter']] },
        { does: 'Close find', keys: [['Esc']] },
      ],
    },
    {
      name: 'Writing',
      shortcuts: [
        { does: 'Bold', keys: [[mod, 'B']] },
        { does: 'Italic', keys: [[mod, 'I']] },
        { does: 'Link', keys: [[mod, 'K']] },
        { does: 'Continue a list', keys: [['Enter']] },
        { does: 'Indent', keys: [['Tab']] },
        { does: 'Outdent', keys: [[shift, 'Tab']] },
        { does: 'Undo', keys: [[mod, 'Z']] },
        { does: 'Redo', keys: [[mod, shift, 'Z']] },
        { does: 'Select the next occurrence', keys: [[mod, 'D']] },
      ],
    },
    {
      name: 'Documents and files',
      shortcuts: [
        { does: 'Show your documents', keys: [[mod, '\\']] },
        { does: 'New document', keys: [[mod, 'N']] },
        { does: 'Open a file', keys: [[mod, 'O']] },
        { does: 'Save', keys: [[mod, 'S']] },
        { does: 'Save as', keys: [[mod, shift, 'S']] },
        { does: 'Print', keys: [[mod, 'P']] },
        ...(ws.native
          ? [
              { does: 'Close the window', keys: [[mod, 'W']] },
              { does: 'Quit', keys: [[mod, 'Q']] },
            ]
          : []),
      ],
    },
    {
      name: 'In your documents and Go to heading',
      shortcuts: [
        { does: 'Move up and down the list', keys: [['↑', '↓']] },
        { does: 'Open the one picked', keys: [['Enter']] },
        { does: 'Delete the document picked', keys: [['Delete']] },
        { does: 'Bring back a deleted document', keys: [[mod, 'Z']] },
        { does: 'Close', keys: [['Esc']] },
      ],
    },
  ];

  let sheet = $state<HTMLElement>();
  let close = $state<HTMLButtonElement>();

  // Tab moves between the close button and the sheet, which scrolls with the arrow keys.
  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    (document.activeElement === close ? sheet : close)?.focus();
  }

  // Focus moves into the sheet and goes back to where it was when the sheet closes.
  $effect(() => {
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (active && active !== document.body && !sheet?.contains(active)) return;
      // If what had focus has closed since, the page takes it.
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
      else (ws.mode === 'read' ? ws.reader : ws.editor)?.focus();
    };
  });
</script>

<button class="scrim" tabindex="-1" aria-label="Close keyboard shortcuts" onclick={() => (ws.shortcutsOpen = false)}></button>
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" tabindex="-1" bind:this={sheet} {onkeydown}>
  <header class="head">
    <h2 id="shortcuts-title">Keyboard shortcuts</h2>
    <button class="icon-btn" aria-label="Close" data-tip="Close" data-key="Esc" bind:this={close} onclick={() => (ws.shortcutsOpen = false)}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" /></svg>
    </button>
  </header>
  <div class="groups">
    {#each groups as group (group.name)}
      <section>
        <h3>{group.name}</h3>
        <dl>
          {#each group.shortcuts as shortcut (shortcut.does)}
            <div class="row">
              <dt>{shortcut.does}</dt>
              <dd>
                {#each shortcut.keys as combo (combo.join(' '))}
                  <span class="combo">
                    {#each combo as key (key)}<kbd>{key}</kbd>{/each}
                    {#if shortcut.gesture}<span class="gesture">{shortcut.gesture}</span>{/if}
                  </span>
                {/each}
              </dd>
            </div>
          {/each}
        </dl>
      </section>
    {/each}
  </div>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 50;
    background: rgb(var(--shadow) / 0.3);
    cursor: default;
    animation: scrim-in 0.2s var(--ease-out);
  }

  .sheet {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 51;
    width: min(46rem, calc(100% - 32px));
    max-height: calc(100% - 48px);
    overflow-y: auto;
    transform: translate(-50%, -50%);
    background: var(--bg-raised);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow:
      0 24px 60px rgb(var(--shadow) / 0.22),
      0 2px 8px rgb(var(--shadow) / 0.1);
    animation: sheet-in 0.2s var(--ease-out);
  }

  @keyframes scrim-in {
    from {
      opacity: 0;
    }
  }

  @keyframes sheet-in {
    from {
      opacity: 0;
      transform: translate(-50%, calc(-50% + 8px));
    }
  }

  .head {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 0.75rem 0.6rem 1.5rem;
    background: var(--bg-raised);
    border-bottom: 1px solid var(--line);
  }

  h2 {
    margin: 0;
    font-size: var(--ui-lg);
    font-weight: 620;
    color: var(--ink-strong);
  }

  .groups {
    columns: 2;
    column-gap: 2.5rem;
    padding: 1.1rem 1.5rem 1.25rem;
  }

  section {
    break-inside: avoid;
    margin-bottom: 1.25rem;
  }

  h3 {
    margin: 0 0 0.3rem;
    font-size: var(--ui-sm);
    font-weight: 620;
    letter-spacing: 0.02em;
    color: var(--ink-soft);
  }

  dl {
    margin: 0;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 32px;
    padding: 0.2rem 0;
    font-size: var(--ui-md);
  }

  .row + .row {
    border-top: 1px solid color-mix(in oklab, var(--line) 60%, transparent);
  }

  dt {
    color: var(--ink);
  }

  dd {
    display: grid;
    justify-items: end;
    gap: 0.25rem;
    margin: 0;
    flex: none;
  }

  .combo {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
  }

  kbd {
    display: inline-grid;
    place-items: center;
    min-width: 24px;
    height: 24px;
    padding: 0 0.4rem;
    border-radius: 5px;
    background: var(--bg-chrome);
    box-shadow:
      inset 0 0 0 1px var(--line),
      0 1px 0 var(--line);
    font: inherit;
    font-size: var(--ui-sm);
    color: var(--ink);
    white-space: nowrap;
  }

  .gesture {
    margin-left: 0.15rem;
    font-size: var(--ui-sm);
    color: var(--ink-soft);
  }

  @media (max-width: 720px) {
    .groups {
      columns: 1;
    }
  }

  @media print {
    .scrim,
    .sheet {
      display: none;
    }
  }
</style>
