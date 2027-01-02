import {
  clinicDate,
  clinicTimes,
  clockLabel,
  mondayOf,
  monthDays,
  monthIntervals,
  shiftMonth,
  timeLabel,
  weekday,
} from './clinicTime';

const HOUR = 3600000;

describe('Bucharest slot times', () => {
  it('skips missing half hours and distinguishes the repeated hour', () => {
    expect(clinicTimes('2026-03-29')).toHaveLength(46);
    const autumn = clinicTimes('2026-10-25');
    expect(autumn).toHaveLength(50);
    expect(new Set(autumn.map(timeLabel)).size).toBe(50);
    expect(new Set(autumn.map(clockLabel)).size).toBe(50);
    expect(autumn.map(clockLabel).filter((label) => label.startsWith('03:00'))).toEqual([
      '03:00 (GMT+3)',
      '03:00 (GMT+2)',
    ]);
    expect(clockLabel(autumn[0])).toBe('00:00');
  });
});

describe('clinic months', () => {
  it('has the right days in a leap February and across the year end', () => {
    expect(monthDays('2028-02')).toHaveLength(29);
    expect(monthDays('2027-02')).toHaveLength(28);
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });

  it('starts weeks on Monday', () => {
    expect(weekday('2027-02-01')).toBe(0);
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
    expect(mondayOf('2027-02-01')).toBe('2027-02-01');
  });

  it.each(['2026-10', '2027-03', '2028-02', '2026-12'])(
    'reads %s in two adjacent intervals within the API limit',
    (month) => {
      const [first, second] = monthIntervals(month);
      expect(first.to).toBe(second.from);
      expect(clinicDate(new Date(first.to))).toBe(month + '-16');
      expect(clinicDate(new Date(Date.parse(first.to) - 1))).toBe(month + '-15');
      expect(clinicDate(new Date(first.from))).toBe(month + '-01');
      expect(clinicDate(new Date(second.to))).toBe(shiftMonth(month, 1) + '-01');
      for (const { from, to } of [first, second])
        expect(Date.parse(to) - Date.parse(from)).toBeLessThanOrEqual(31 * 24 * HOUR);
    },
  );

  it('shows why October cannot be read at once', () => {
    const [first, second] = monthIntervals('2026-10');
    expect(Date.parse(second.to) - Date.parse(first.from)).toBe((31 * 24 + 1) * HOUR);
  });
});
