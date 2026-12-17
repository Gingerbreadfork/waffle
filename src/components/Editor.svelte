<script lang="ts">
  import { untrack } from 'svelte';
  import { getWorkspace, BAR_INSET } from '../lib/workspace.svelte';
  import { createEditor } from '../lib/editor';
  import { docStats } from '../lib/markdown';

  const ws = getWorkspace();

  const STRIP_INSET = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--strip-h')) || 34;

  let counting: ReturnType<typeof setTimeout> | undefined;

  // Counted after a pause, since a dragged selection changes many times a second.
  function countSelection() {
    clearTimeout(counting);
    counting = setTimeout(() => {
      // While finding, the selection is only the current match.
      const text = ws.findOpen ? '' : (ws.editor?.selectedText() ?? '');
      ws.selectedWords = text.trim() ? docStats(text).words : 0;
    }, 80);
  }

  function attach(host: HTMLElement) {
    const { api, destroy } = createEditor(host, {
      onChange: () => ws.onEditorChange(),
      onEscape: () => {
        if (ws.findOpen) ws.closeFind();
        else void ws.setMode('read');
      },
      onImages: (images, at) => void ws.addImageFiles(images, at),
      onTyping: () => {
        if (ws.focus && ws.mode === 'write') ws.chromeQuiet = true;
      },
      onBlur: () => (ws.chromeQuiet = false),
      onSelection: countSelection,
      topInset: BAR_INSET,
      bottomInset: STRIP_INSET,
    });
    ws.editor = api;
    untrack(() => {
      api.setFocusMode(ws.focus);
      api.setSpellcheck(ws.spellcheck);
      if (ws.current) api.setContent(ws.current.content, ws.current.cursor);
    });
    return () => {
      clearTimeout(counting);
      destroy();
      ws.editor = null;
    };
  }

  $effect(() => {
    ws.editor?.setFocusMode(ws.focus);
  });

  $effect(() => {
    ws.editor?.setSpellcheck(ws.spellcheck);
  });

  $effect(() => {
    void ws.findOpen;
    countSelection();
  });

  // The chrome only goes quiet while writing with focus on.
  $effect(() => {
    if (ws.mode !== 'write' || !ws.focus) ws.chromeQuiet = false;
  });

  // Moving the pointer brings the chrome back. A still pointer under scrolling text does not.
  $effect(() => {
    if (!ws.chromeQuiet) return;
    let from: { x: number; y: number } | undefined;
    const onmove = (event: PointerEvent) => {
      from ??= { x: event.clientX, y: event.clientY };
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 4) ws.chromeQuiet = false;
    };
    window.addEventListener('pointermove', onmove);
    return () => window.removeEventListener('pointermove', onmove);
  });
</script>

<section class={['view', 'view-write', { 'is-active': ws.mode === 'write' }]} aria-label="Writing">
  <div class="host" {@attach attach}></div>
</section>

<style>
  .view-write {
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  /* A container, so the editor can tell whether its margins have room for hanging marks. */
  .host {
    flex: 1;
    min-height: 0;
    container-type: inline-size;
  }
</style>
