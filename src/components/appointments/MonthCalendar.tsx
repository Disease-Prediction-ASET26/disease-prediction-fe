import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { dateLabel, monthDays, monthLabel, monthOf, weekday } from '../../domain/clinicTime';
import { Icon } from '../ui/Icon';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export interface MonthCalendarProps {
  month: string;
  today: string;
  /** Open times by day. Null when that day could not be loaded. */
  countOf: (day: string) => number | null;
  selected: ReadonlySet<string>;
  busy: boolean;
  disabled: boolean;
  onToggle: (day: string) => void;
  /** False when that month cannot be shown. */
  onMonth: (step: number) => boolean;
}

/** Monday-first month grid. Arrow keys move by day and week, Page Up and Page Down by month. */
export function MonthCalendar(props: MonthCalendarProps) {
  const { month, today, countOf, selected, busy, disabled, onToggle, onMonth } = props;
  const days = monthDays(month);
  const [active, setActive] = useState(today);
  const grid = useRef<HTMLTableElement>(null);
  const moveFocus = useRef(false);
  // The one day in the tab order. It keeps its number when the month changes.
  const current =
    monthOf(active) === month
      ? active
      : monthOf(today) === month
        ? today
        : days[Math.min(Number(active.slice(8)), days.length) - 1];

  useEffect(() => {
    // A previous selection may have scrolled the week sideways on a narrow phone.
    const scroll = grid.current?.parentElement;
    if (scroll) scroll.scrollLeft = 0;
  }, [month]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLElement>('button[tabindex="0"]')?.focus();
  }, [current]);

  function onKeyDown(event: KeyboardEvent) {
    const position = days.indexOf(current);
    let next: number;
    if (event.key in STEPS) next = position + STEPS[event.key];
    else if (event.key === 'Home') next = position - weekday(current);
    else if (event.key === 'End') next = position + 6 - weekday(current);
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      moveFocus.current = onMonth(event.key === 'PageUp' ? -1 : 1);
      return;
    } else return;
    event.preventDefault();
    const day = days[Math.max(0, Math.min(next, days.length - 1))];
    if (day === current) return;
    moveFocus.current = true;
    setActive(day);
  }

  const cells: (string | null)[] = [...Array<null>(weekday(days[0])).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  return (
    <div className="calendar-scroll">
      <table ref={grid} className="month-grid" aria-label={monthLabel(month)} aria-busy={busy}>
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col">
                <span aria-hidden="true">{name.slice(0, 3)}</span>
                <span className="visually-hidden">{name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => {
                if (!day) return <td key={j} />;
                const past = day < today;
                const count = busy ? undefined : countOf(day);
                const on = selected.has(day);
                // Keep unavailable dates focusable for keyboard exploration, but never toggle them.
                const unavailable = past || disabled || count == null || count === 0;
                const times =
                  count === undefined
                    ? 'loading'
                    : count === null
                      ? 'availability unknown'
                      : `${count} open ${count === 1 ? 'time' : 'times'}`;
                return (
                  <td key={j}>
                    <button
                      type="button"
                      className={'month-day' + (count ? ' has-times' : '')}
                      aria-pressed={on}
                      aria-disabled={unavailable}
                      aria-current={day === today ? 'date' : undefined}
                      aria-label={`${dateLabel(day)}, ${past ? 'past' : times}`}
                      tabIndex={day === current ? 0 : -1}
                      onKeyDown={onKeyDown}
                      onClick={() => {
                        setActive(day);
                        if (!unavailable) onToggle(day);
                      }}
                    >
                      <span className="month-day-number">{Number(day.slice(8))}</span>
                      {!past && (
                        <span className="month-day-count">
                          {on && <Icon name="check" size={13} />}
                          {count === undefined ? '…' : count === null ? '?' : count || '–'}
                          {!!count && <span className="month-day-word"> open</span>}
                        </span>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
