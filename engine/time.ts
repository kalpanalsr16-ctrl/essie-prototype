// Simulated local time. Persona timestamps are naive local strings ("2026-11-29T14:30").
// We treat them as minutes on a single clock, using UTC internally so the host time zone never matters.

export function toMin(iso: string): number {
  const s = iso.length === 16 ? iso + ':00Z' : iso.endsWith('Z') ? iso : iso + 'Z';
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) throw new Error(`Bad timestamp: ${iso}`);
  return Math.round(ms / 60000);
}

export function fromMin(min: number): string {
  return new Date(min * 60000).toISOString().slice(0, 16);
}

export const dateOf = (iso: string): string => iso.slice(0, 10);
export const hhmm = (iso: string): string => iso.slice(11, 16);
export const at = (date: string, time: string): string => `${date}T${time}`;
export const addMinutes = (iso: string, m: number): string => fromMin(toMin(iso) + m);
export const minutesOfDay = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const isoMin = (a: string, b: string): string => (a <= b ? a : b);

export function addDays(date: string, days: number): string {
  return fromMin(toMin(date + 'T00:00') + days * 1440).slice(0, 10);
}

export function weekdayOf(date: string): string {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

/** True when the clock time falls in [start, end), wrapping past midnight. */
export function inWindow(time: string, start: string, end: string): boolean {
  const t = minutesOfDay(time), s = minutesOfDay(start), e = minutesOfDay(end);
  return s <= e ? t >= s && t < e : t >= s || t < e;
}
