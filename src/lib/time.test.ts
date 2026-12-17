import { describe, expect, it } from 'vitest';
import { dateGroup, dayLabel, groupByDate } from './time';

// Thursday afternoon, in whatever zone the tests run in.
const now = new Date(2026, 11, 17, 15, 30).getTime();
const at = (month: number, day: number, hour = 12, year = 2026) => new Date(year, month, day, hour).getTime();

describe('dateGroup', () => {
  it('counts today from midnight', () => {
    expect(dateGroup(at(11, 17, 0), now)).toBe('today');
    expect(dateGroup(now, now)).toBe('today');
    expect(dateGroup(at(11, 16, 23), now)).toBe('week');
  });

  it('counts this week as the six days before today', () => {
    expect(dateGroup(at(11, 11, 0), now)).toBe('week');
    expect(dateGroup(at(11, 10, 23), now)).toBe('earlier');
    expect(dateGroup(at(5, 1, 12, 2024), now)).toBe('earlier');
  });

  it('puts a time from a clock that runs ahead in today', () => {
    expect(dateGroup(at(11, 18), now)).toBe('today');
  });
});

describe('groupByDate', () => {
  const docs = [
    { name: 'a', when: at(11, 17, 9) },
    { name: 'b', when: at(11, 17, 8) },
    { name: 'c', when: at(11, 1) },
  ];

  it('keeps the order within a group and leaves out empty groups', () => {
    const groups = groupByDate(docs, (d) => d.when, now);
    expect(groups.map((g) => g.label)).toEqual(['Today', 'Earlier']);
    expect(groups[0].items.map((d) => d.name)).toEqual(['a', 'b']);
    expect(groups[1].items.map((d) => d.name)).toEqual(['c']);
  });

  it('returns nothing for an empty list', () => {
    expect(groupByDate([], () => 0, now)).toEqual([]);
  });
});

describe('dayLabel', () => {
  it('says nothing for today and names yesterday', () => {
    expect(dayLabel(at(11, 17, 1), now)).toBe('');
    expect(dayLabel(at(11, 16, 1), now)).toBe('Yesterday');
  });

  it('names the weekday within the week', () => {
    const tuesday = at(11, 15);
    expect(dayLabel(tuesday, now)).toBe(new Date(tuesday).toLocaleDateString(undefined, { weekday: 'long' }));
  });

  it('gives a date before that, with the year when it differs', () => {
    expect(dayLabel(at(11, 1), now)).not.toContain('2026');
    expect(dayLabel(at(11, 1), now)).toContain('1');
    expect(dayLabel(at(5, 1, 12, 2024), now)).toContain('2024');
  });
});
