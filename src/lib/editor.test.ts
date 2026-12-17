import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, type TransactionSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { findField, replaceCurrent, replaceEvery, startFind, toggleWrap } from './editor';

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

describe('find in the editor', () => {
  const query = (text: string, extra = {}) => ({ text, matchCase: false, wholeWord: false, ...extra });

  function finding(doc: string, text: string, from = 0, extra = {}): EditorState {
    const state = EditorState.create({ doc, extensions: findField });
    return startFind(state, query(text, extra), from).state;
  }

  const status = (state: EditorState) => {
    const { matches, index } = state.field(findField);
    return `${index + 1} of ${matches.length}`;
  };

  it('counts matches and starts from the given place', () => {
    expect(status(finding('one two one two one', 'one'))).toBe('1 of 3');
    expect(status(finding('one two one two one', 'one', 5))).toBe('2 of 3');
    expect(status(finding('one two one two one', 'one', 17))).toBe('1 of 3');
    expect(status(finding('one two', 'three'))).toBe('0 of 0');
  });

  it('applies whole word and match case', () => {
    expect(status(finding('One stone one', 'one', 0, { wholeWord: true }))).toBe('1 of 2');
    expect(status(finding('One stone one', 'one', 0, { matchCase: true }))).toBe('1 of 2');
    expect(status(finding('One stone one', 'one', 0, { wholeWord: true, matchCase: true }))).toBe('1 of 1');
  });

  it('stops finding for an empty query', () => {
    const state = startFind(finding('one two', 'one'), query('  ')).state;
    expect(state.field(findField).query).toBeNull();
  });

  it('replaces the current match and moves to the next', () => {
    const next = replaceCurrent(finding('one two one', 'one'), 'three')!.state;
    expect(next.doc.toString()).toBe('three two one');
    expect(status(next)).toBe('1 of 1');
    expect(next.field(findField).matches[0]).toEqual({ from: 10, to: 13 });
  });

  it('does not match again inside the text it just put in', () => {
    const next = replaceCurrent(finding('a b a', 'a'), 'aa')!.state;
    expect(next.doc.toString()).toBe('aa b a');
    expect(next.field(findField).index).toBe(2);
  });

  it('replaces every match at once', () => {
    const next = replaceEvery(finding('one two one', 'one'), '1')!.state;
    expect(next.doc.toString()).toBe('1 two 1');
    expect(status(next)).toBe('0 of 0');
    expect(replaceEvery(next, 'x')).toBeNull();
  });

  it('keeps its place when text is typed before the current match', () => {
    const state = finding('one two one', 'one', 5);
    const next = state.update({ changes: { from: 0, insert: 'one ' } }).state;
    expect(status(next)).toBe('3 of 3');
  });
});
