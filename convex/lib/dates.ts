/**
 * Loan dates are calendar days ("YYYY-MM-DD"), not instants, so they compare
 * correctly as strings and never shift when a timezone changes.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  // The round trip rejects impossible days such as 2026-02-31.
  return !Number.isNaN(parsed.getTime()) && toIsoDate(parsed.getTime()) === value;
}

export function toIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The server's calendar day (UTC). Used for every enforced rule. */
export function utcToday(): string {
  return toIsoDate(Date.now());
}

export function addDays(date: string, days: number): string {
  return toIsoDate(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
}

/** Both ranges include their end day. */
export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}
