import type { Visit } from '../api/appointments';
import { clinicTimes, clockLabel, SLOT_MS } from './clinicTime';

/**
 * A doctor's working hours, kept as clinic wall times so they survive a change of date. The end is
 * excluded. `END_OF_DAY` stands for midnight at the end of the day.
 */
export interface TimeRange {
  id: number;
  from: string;
  to: string;
}
export const END_OF_DAY = '24:00';

/** The label doubles as the key: it is unique within a day, also when the clocks go back. */
export const dayTimes = (day: string) =>
  clinicTimes(day).map((start) => ({ start, label: clockLabel(start) }));

export type SlotState = 'new' | 'closed' | 'open' | 'booked' | 'past';
export interface PreviewSlot {
  start: string;
  state: SlotState;
}
export interface Preview {
  slots: PreviewSlot[];
  /** By range ID. Nothing can be published while a range is invalid. */
  errors: Record<number, string>;
}

export function slotState(
  start: string,
  entries: readonly Visit[],
  withdrawn: readonly string[],
  now: number,
): SlotState {
  const time = Date.parse(start);
  const active = entries.filter((row) => !row.cancelledAt && Date.parse(row.startsAt) === time);
  if (active.some((row) => row.appointmentId)) return 'booked';
  if (time <= now) return 'past';
  if (active.length) return 'open';
  return withdrawn.some((other) => Date.parse(other) === time) ? 'closed' : 'new';
}

export function previewSlots(
  day: string,
  ranges: readonly TimeRange[],
  entries: readonly Visit[],
  withdrawn: readonly string[],
  now: number,
): Preview {
  const times = dayTimes(day);
  const index = new Map(times.map(({ label }, i) => [label, i]));
  index.set(END_OF_DAY, times.length);
  const errors: Record<number, string> = {};
  const spans = ranges.map(({ id, from, to }) => {
    const start = index.get(from);
    const end = index.get(to);
    if (start === undefined || end === undefined) {
      const missing = start === undefined ? from : to;
      errors[id] = `${missing} does not exist on this date because the clocks change.`;
    } else if (start >= end) errors[id] = 'The end must be after the start.';
    return { id, start: start ?? 0, end: end ?? 0 };
  });
  const valid = spans.filter(({ id }) => !errors[id]);
  for (const a of valid)
    if (valid.some((b) => b.id !== a.id && a.start < b.end && b.start < a.end))
      errors[a.id] = 'This range overlaps another one.';
  if (Object.keys(errors).length) return { slots: [], errors };
  const slots = spans
    .sort((a, b) => a.start - b.start)
    .flatMap(({ start, end }) => times.slice(start, end))
    .map(({ start }) => ({ start, state: slotState(start, entries, withdrawn, now) }));
  return { slots, errors };
}

/** New times are on and closed times are off, until the doctor switches them. */
export const isOn = ({ start, state }: PreviewSlot, switched: ReadonlySet<string>) =>
  state === 'new' ? !switched.has(start) : state === 'closed' && switched.has(start);

/** A free range after the last one, starting an hour later. Null when the day is full. */
export function nextRange(day: string, ranges: readonly TimeRange[]): Omit<TimeRange, 'id'> | null {
  const labels = dayTimes(day).map(({ label }) => label);
  const ends = ranges.map(({ to }) => (to === END_OF_DAY ? labels.length : labels.indexOf(to)));
  const last = Math.max(0, ...ends);
  if (last >= labels.length) return null;
  const gap = 3600000 / SLOT_MS;
  const start = ranges.length ? Math.min(last + gap, labels.length - 1) : labels.indexOf('09:00');
  return { from: labels[start], to: labels[start + 6] ?? END_OF_DAY };
}
