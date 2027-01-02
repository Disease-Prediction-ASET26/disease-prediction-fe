const timeZone = 'Europe/Bucharest';
export const SLOT_MS = 1800000;
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
});
export const clinicDate = (date: Date) => dateFormat.format(date);
export function shiftDay(day: string, days: number) {
  const date = new Date(day + 'T12:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
// Walk actual instants so a skipped hour cannot be booked and repeated times have distinct offsets.
export function clinicTimes(day: string) {
  const midnight = Date.parse(day + 'T00:00Z');
  const times: string[] = [];
  for (let i = -6; i < 48; i++) {
    const instant = new Date(midnight + i * SLOT_MS);
    if (clinicDate(instant) === day) times.push(instant.toISOString());
  }
  return times;
}
export function timeLabel(start: string) {
  const instant = new Date(start);
  return (
    timeFormat.format(instant) + ' – ' + timeFormat.format(new Date(instant.getTime() + SLOT_MS))
  );
}

const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const offsetFormat = new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'shortOffset' });
/** For example "GMT+2" in winter and "GMT+3" in summer. */
export const offsetLabel = (start: string) =>
  offsetFormat.formatToParts(new Date(start)).find((part) => part.type === 'timeZoneName')?.value ??
  '';
/** Clinic wall time. The hour that repeats in autumn also carries its offset. */
export function clockLabel(start: string) {
  const time = Date.parse(start);
  const clock = clockFormat.format(time);
  const repeated = [-3600000, 3600000].some(
    (shift) =>
      clockFormat.format(time + shift) === clock &&
      clinicDate(new Date(time + shift)) === clinicDate(new Date(time)),
  );
  return repeated ? `${clock} (${offsetLabel(start)})` : clock;
}
export const slotLabel = (start: string) =>
  `${clockLabel(start)} – ${clockLabel(new Date(Date.parse(start) + SLOT_MS).toISOString())}`;

// Calendar dates carry no zone, so format them at noon UTC.
const noon = (day: string) => new Date(day + 'T12:00Z');
const dateLabelFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const monthLabelFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});
export const dateLabel = (day: string) => dateLabelFormat.format(noon(day)).replace(',', '');
export const monthLabel = (month: string) => monthLabelFormat.format(noon(month + '-01'));
export const monthOf = (day: string) => day.slice(0, 7);
export function shiftMonth(month: string, months: number) {
  const date = noon(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}
export function monthDays(month: string) {
  const days: string[] = [];
  for (let day = month + '-01'; monthOf(day) === month; day = shiftDay(day, 1)) days.push(day);
  return days;
}
/** 0 for Monday to 6 for Sunday. */
export const weekday = (day: string) => (noon(day).getUTCDay() + 6) % 7;
export const mondayOf = (day: string) => shiftDay(day, -weekday(day));
export const dayStart = (day: string) => clinicTimes(day)[0];
/** October has 31 days and one hour, over the API limit, so a month is always read in two parts. */
export function monthIntervals(month: string) {
  const middle = dayStart(month + '-16');
  return [
    { from: dayStart(month + '-01'), to: middle },
    { from: middle, to: dayStart(shiftMonth(month, 1) + '-01') },
  ];
}
