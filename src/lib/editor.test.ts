import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { toggleWrap } from './editor';

// Runs a formatting command and shows the selection in brackets.
function wrap(doc: string, from: number, to: number, markers: string[]): string {
  let state = EditorState.create({ doc, selection: EditorSelection.range(from, to) });
  const view = {
    get state() {
      return state;
    },
    dispatch(...specs: TransactionSpec[]) {
      state = state.update(...specs).state;
    },
  } as unknown as EditorView;
  toggleWrap(markers)(view);
  const { from: a, to: b } = state.selection.main;
  const text = state.doc.toString();
  return `${text.slice(0, a)}[${text.slice(a, b)}]${text.slice(b)}`;
}

const bold = ['**', '__'];
const italic = ['_', '*'];

describe('toggleWrap', () => {
  it('wraps the word at the cursor', () => {
    expect(wrap('a word b', 3, 3, bold)).toBe('a **[word]** b');
  });

  it('unwraps from a cursor inside the word', () => {
    expect(wrap('a **word** b', 6, 6, bold)).toBe('a wo[]rd b');
  });

  it('unwraps a selection between the markers', () => {
    expect(wrap('a **word** b', 4, 8, bold)).toBe('a [word] b');
  });

  it('unwraps a selection that includes the markers', () => {
    expect(wrap('a **word** b', 2, 10, bold)).toBe('a [word] b');
  });

  it('adds italics inside bold rather than taking a bold star', () => {
    expect(wrap('a **word** b', 6, 6, italic)).toBe('a **_[word]_** b');
  });

  it('removes either italic spelling', () => {
    expect(wrap('a *word* b', 4, 4, italic)).toBe('a w[]ord b');
    expect(wrap('a _word_ b', 4, 4, italic)).toBe('a w[]ord b');
  });

  it('leaves the cursor between new markers on an empty spot', () => {
    expect(wrap('a  b', 2, 2, bold)).toBe('a **[]** b');
  });
});
