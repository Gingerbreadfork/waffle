import { describe, expect, it } from 'vitest';
import { setTaskMark } from './workspace.svelte';

describe('setTaskMark', () => {
  it('ticks and clears plain, ordered and nested tasks', () => {
    expect(setTaskMark('- [ ] a', true)).toBe('- [x] a');
    expect(setTaskMark('  * [X] b', false)).toBe('  * [ ] b');
    expect(setTaskMark('3) [ ] c', true)).toBe('3) [x] c');
  });

  it('reaches tasks inside quotes and on a footnote line', () => {
    expect(setTaskMark('> > - [ ] quoted', true)).toBe('> > - [x] quoted');
    expect(setTaskMark('[^1]: - [ ] noted', true)).toBe('[^1]: - [x] noted');
  });

  it('leaves lines without a task box alone', () => {
    expect(setTaskMark('- plain item', true)).toBeNull();
    expect(setTaskMark('text [ ] here', true)).toBeNull();
  });
});
