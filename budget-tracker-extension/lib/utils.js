// Date/period helpers shared by the calendar, summaries, and overview views.
//
// Transactions store their date as a plain 'YYYY-MM-DD' string. Passing that
// straight to `new Date(str)` parses it as UTC midnight, per the ECMAScript
// date-only string rule — in any negative-UTC-offset timezone (most of the
// Americas), that lands on the *previous* local calendar day. Compared against
// local-time boundaries like startOfMonth()/startOfDay(), that silently drops
// transactions dated near a month boundary from "this month" totals, and
// shifts everything else by a day. parseISODate() below builds the Date in
// local time instead, matching how every other helper here operates.

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Turns a stored 'YYYY-MM-DD' transaction date into a real local-midnight
// Date object. Always use this (not `new Date(isoString)`) when comparing a
// transaction's date against other Date objects.
export function parseISODate(isoDateStr) {
  if (isoDateStr instanceof Date) return isoDateStr;
  const [y, m, d] = String(isoDateStr).slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toISODate(date) {
  // Already a plain date string — nothing to convert, and re-parsing it via
  // `new Date()` below would incorrectly reinterpret it as UTC and shift it.
  if (typeof date === 'string' && ISO_DATE_RE.test(date)) return date;
  const d = new Date(date);
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
}

export function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function startOfWeek(date, weekStartsOn = 0) {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = (day - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

export function startOfMonth(date) {
  const d = startOfDay(date);
  d.setDate(1);
  return d;
}

export function endOfMonth(date) {
  const d = startOfMonth(date);
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return d;
}

export function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

export function addMonths(date, n) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + n);
  return d;
}

export function isSameDay(a, b) {
  return toISODate(a) === toISODate(b);
}

export function formatMonthYear(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date);
}

export function formatShortDate(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(date));
}

// Splits a month into week (7-day) or fortnight (14-day) buckets starting
// from the 1st, for the "spending by week/fortnight/month" summary views.
export function bucketPeriods(monthDate, granularity) {
  const start = startOfMonth(monthDate);
  const end = endOfMonth(monthDate);
  const span = granularity === 'week' ? 7 : granularity === 'fortnight' ? 14 : 31;
  const buckets = [];
  let cursor = start;
  let idx = 1;
  while (cursor <= end) {
    const bucketEnd = new Date(Math.min(addDays(cursor, span - 1).getTime(), end.getTime()));
    buckets.push({
      label: granularity === 'month' ? formatMonthYear(monthDate) : `${granularity === 'week' ? 'Week' : 'Fortnight'} ${idx}`,
      start: cursor,
      end: bucketEnd,
    });
    cursor = addDays(bucketEnd, 1);
    idx += 1;
  }
  return buckets;
}

export function sumTransactions(transactions, { type, categoryId, from, to } = {}) {
  return transactions
    .filter((t) => {
      if (type && t.type !== type) return false;
      if (categoryId && t.categoryId !== categoryId) return false;
      const d = parseISODate(t.date);
      if (from && d < startOfDay(from)) return false;
      if (to && d > new Date(new Date(to).setHours(23, 59, 59, 999))) return false;
      return true;
    })
    .reduce((sum, t) => sum + t.amount, 0);
}

// Categorical palettes are a fixed 8-slot order (never cycled/regenerated —
// see shared/theme.css). Beyond 8 series, fold the smallest into "Other"
// rather than inventing a 9th hue.
export function foldIntoTopNPlusOther(items, n = 8, otherLabel = 'Other') {
  if (items.length <= n) return items;
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, n - 1);
  const rest = sorted.slice(n - 1);
  const otherValue = rest.reduce((sum, i) => sum + i.value, 0);
  return [...top, { label: otherLabel, value: otherValue, categoryId: 'other' }];
}

export function debounce(fn, wait = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}
