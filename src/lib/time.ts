export type DateGroup = 'today' | 'week' | 'earlier';

export const DATE_GROUPS: { id: DateGroup; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'earlier', label: 'Earlier' },
];

// Midnight at the start of the day `days` before the one holding `ts`.
function dayStart(ts: number, days = 0): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return d.getTime();
}

// Today is the calendar day, and this week is the six days before it.
export function dateGroup(ts: number, now = Date.now()): DateGroup {
  if (ts >= dayStart(now)) return 'today';
  return ts >= dayStart(now, 6) ? 'week' : 'earlier';
}

// Splits items into the date groups that have any, keeping the order they came in.
export function groupByDate<T>(items: T[], stamp: (item: T) => number, now = Date.now()): { id: DateGroup; label: string; items: T[] }[] {
  return DATE_GROUPS.map((group) => ({ ...group, items: items.filter((item) => dateGroup(stamp(item), now) === group.id) })).filter(
    (group) => group.items.length,
  );
}

// The day to show beside an item under its group label. Today needs none.
export function dayLabel(ts: number, now = Date.now()): string {
  if (ts >= dayStart(now)) return '';
  if (ts >= dayStart(now, 1)) return 'Yesterday';
  const d = new Date(ts);
  if (ts >= dayStart(now, 6)) return d.toLocaleDateString(undefined, { weekday: 'long' });
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
}
