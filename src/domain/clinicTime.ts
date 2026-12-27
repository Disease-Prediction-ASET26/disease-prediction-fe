const timeZone = 'Europe/Bucharest';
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
    const instant = new Date(midnight + i * 1800000);
    if (clinicDate(instant) === day) times.push(instant.toISOString());
  }
  return times;
}
export function timeLabel(start: string) {
  const instant = new Date(start);
  return (
    timeFormat.format(instant) + ' – ' + timeFormat.format(new Date(instant.getTime() + 1800000))
  );
}
