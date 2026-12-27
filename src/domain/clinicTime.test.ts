import { clinicTimes, timeLabel } from './clinicTime';
describe('Bucharest slot times', () => {
  it('skips missing half hours and distinguishes the repeated hour', () => {
    expect(clinicTimes('2026-03-29')).toHaveLength(46);
    const autumn = clinicTimes('2026-10-25');
    expect(autumn).toHaveLength(50);
    expect(new Set(autumn.map(timeLabel)).size).toBe(50);
  });
});
