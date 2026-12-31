import type { Visit } from '../api/appointments';
import { clinicTimes, clockLabel } from './clinicTime';
import { END_OF_DAY, isOn, nextRange, previewSlots } from './slotRanges';

const day = '2027-02-05';
const at = (clock: string, date = day) =>
  clinicTimes(date).find((start) => clockLabel(start) === clock) ?? '';
const range = (id: number, from: string, to: string) => ({ id, from, to });
const row = (startsAt: string, rest: Partial<Visit> = {}): Visit => ({
  slotId: startsAt,
  startsAt,
  doctorName: 'Dr Test',
  specialty: 'Neurology',
  address: 'Clinic',
  ...rest,
});
const morning = Date.parse(at('08:00'));
const workday = [range(0, '09:00', '12:00'), range(1, '13:00', '16:00')];

describe('slot preview', () => {
  it('leaves lunch free, excludes one time and protects a booking', () => {
    const { slots, errors } = previewSlots(
      day,
      workday,
      [row(at('14:00'), { appointmentId: 'visit' })],
      [],
      morning,
    );
    expect(errors).toEqual({});
    expect(slots).toHaveLength(12);
    const labels = slots.map(({ start }) => clockLabel(start));
    expect(labels).not.toContain('12:00');
    expect(labels).not.toContain('12:30');
    expect(labels).not.toContain('16:00');
    expect(slots.find(({ start }) => start === at('14:00'))?.state).toBe('booked');
    expect(slots.filter((slot) => isOn(slot, new Set([at('10:30')])))).toHaveLength(10);
  });

  it('tells past, open, closed and cancelled times apart', () => {
    const { slots } = previewSlots(
      day,
      [range(0, '09:00', '11:30')],
      [
        row(at('09:30')),
        row(at('10:00'), { appointmentId: 'gone', cancelledAt: at('08:00') }),
        row(at('10:30'), { appointmentId: 'gone', cancelledAt: at('08:00') }),
      ],
      [at('10:30')],
      Date.parse(at('09:00')),
    );
    expect(slots.map(({ state }) => state)).toEqual(['past', 'open', 'new', 'closed', 'new']);
    expect(isOn(slots[3], new Set())).toBe(false);
    expect(isOn(slots[3], new Set([at('10:30')]))).toBe(true);
  });

  it('accepts touching ranges in any order and rejects overlaps and empty ranges', () => {
    const touching = [range(0, '10:00', '11:00'), range(1, '09:00', '10:00')];
    const { slots } = previewSlots(day, touching, [], [], morning);
    expect(slots.map(({ start }) => clockLabel(start))).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
    ]);
    const overlap = previewSlots(
      day,
      [range(0, '09:00', '12:00'), range(1, '11:30', '13:00')],
      [],
      [],
      morning,
    );
    expect(overlap.slots).toEqual([]);
    expect(Object.keys(overlap.errors)).toEqual(['0', '1']);
    expect(previewSlots(day, [range(0, '10:00', '10:00')], [], [], 0).errors[0]).toMatch(/after/);
  });

  it('covers both clock changes', () => {
    const spring = '2027-03-28';
    const autumn = '2027-10-31';
    const wholeDay = [range(0, '00:00', END_OF_DAY)];
    expect(previewSlots(spring, wholeDay, [], [], 0).slots).toHaveLength(46);
    expect(previewSlots(autumn, wholeDay, [], [], 0).slots).toHaveLength(50);
    expect(previewSlots(spring, [range(0, '02:00', '05:00')], [], [], 0).slots).toHaveLength(4);
    expect(previewSlots(spring, [range(0, '03:00', '05:00')], [], [], 0).errors[0]).toMatch(
      /03:00 does not exist/,
    );
    expect(
      previewSlots(autumn, [range(0, '03:00 (GMT+3)', '03:00 (GMT+2)')], [], [], 0).slots,
    ).toHaveLength(2);
  });

  it('suggests the next range after a break and stops at the end of the day', () => {
    expect(nextRange(day, [workday[0]])).toEqual({ from: '13:00', to: '16:00' });
    expect(nextRange(day, [range(0, '20:00', '23:00')])).toEqual({
      from: '23:30',
      to: END_OF_DAY,
    });
    expect(nextRange(day, [range(0, '20:00', END_OF_DAY)])).toBeNull();
  });
});
