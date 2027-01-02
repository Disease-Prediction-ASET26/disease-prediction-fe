import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AppointmentClient, Visit } from '../../api/appointments';
import { NetworkError } from '../../api/errors';
import { useCalendarAction } from '../../application/useCalendarAction';
import { useMonthVisits } from '../../application/useMonthVisits';
import { useResourceCache } from '../../application/resourceCache';
import type { ResourceCache } from '../../application/resourceCache';
import { SPECIALTIES } from '../../domain/admin';
import {
  clinicDate,
  clockLabel,
  dateLabel,
  monthLabel,
  monthOf,
  offsetLabel,
  shiftMonth,
  slotLabel,
} from '../../domain/clinicTime';
import { PATHS } from '../../routing/paths';
import { Icon } from '../ui/Icon';
import { EmptyState } from '../ui/Layout';
import { Skeleton } from '../ui/Skeleton';
import { CalendarNotice, LoadProblem } from './CalendarNotice';
import { MonthCalendar } from './MonthCalendar';

const dayOf = (row: Visit) => clinicDate(new Date(row.startsAt));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Date, then doctor and clinic. Doctors who share a name stay apart. */
function groupTimes(rows: Visit[]) {
  const days = new Map<string, Map<string, Visit[]>>();
  for (const row of rows) {
    const doctors = days.get(dayOf(row)) ?? new Map<string, Visit[]>();
    days.set(dayOf(row), doctors);
    const key = JSON.stringify([row.doctorId ?? row.doctorName, row.address]);
    doctors.set(key, [...(doctors.get(key) ?? []), row]);
  }
  return [...days].map(([day, doctors]) => ({ day, doctors: [...doctors] }));
}

export interface AvailabilitySearchProps {
  client: AppointmentClient;
  consent: boolean;
  initialSpecialty: string;
  onBooked: (visit: Visit) => void;
}

export function AvailabilitySearch(props: AvailabilitySearchProps) {
  const { client, consent, initialSpecialty, onBooked } = props;
  const today = clinicDate(new Date());
  const [month, setMonth] = useState(monthOf(today));
  const [specialty, setSpecialty] = useState(initialSpecialty);
  const [days, setDays] = useState<ReadonlySet<string>>(new Set());
  // The key is the request ID. It stays the same until another time is chosen.
  const [chosen, choose] = useState<{ visit: Visit; key: string } | null>(null);
  const { pending, notice, setNotice, run } = useCalendarAction();
  const cache = useResourceCache();
  const { data, error, busy, refresh } = useMonthVisits(client, 'availability', month, specialty);
  const results = useRef<HTMLDivElement>(null);
  const resultsPanel = useRef<HTMLElement>(null);
  const [previousHeight, setPreviousHeight] = useState(0);
  const review = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (chosen) review.current?.focus();
  }, [chosen]);

  const counts = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const row of data?.entries ?? []) byDay.set(dayOf(row), (byDay.get(dayOf(row)) ?? 0) + 1);
    return byDay;
  }, [data]);

  // A refresh or a specialty change can fill a previously selected day. Do not retain an
  // invisible filter for that day; an unknown half-month is not the same as a full day.
  useEffect(() => {
    if (!data || busy) return;
    setDays((old) => {
      const next = new Set(
        [...old].filter(
          (day) => !data.loaded[Number(day.slice(8)) < 16 ? 0 : 1] || counts.has(day),
        ),
      );
      return next.size === old.size ? old : next;
    });
  }, [busy, counts, data]);

  const rows = useMemo(
    () => (data?.entries ?? []).filter((row) => !days.size || days.has(dayOf(row))),
    [data, days],
  );
  const groups = useMemo(() => groupTimes(rows), [rows]);
  const lastResults = useRef<{
    cache: ResourceCache | null;
    month: string;
    days: ReadonlySet<string>;
    rows: Visit[];
    groups: ReturnType<typeof groupTimes>;
    incomplete: boolean;
  } | null>(null);
  const incomplete = !!data?.problem;
  useEffect(() => {
    if (data) lastResults.current = { cache, month, days, rows, groups, incomplete };
    else if (lastResults.current?.cache !== cache) lastResults.current = null;
  }, [cache, data, days, groups, incomplete, month, rows]);

  function countOf(day: string) {
    const known = data?.loaded[Number(day.slice(8)) < 16 ? 0 : 1];
    return known ? (counts.get(day) ?? 0) : null;
  }
  function goTo(next: string) {
    if (next < monthOf(today) || pending) return false;
    setPreviousHeight(resultsPanel.current?.getBoundingClientRect().height ?? 0);
    setMonth(next);
    setDays(new Set());
    choose(null);
    setNotice(null);
    return true;
  }
  function filter(change: () => void) {
    setPreviousHeight(resultsPanel.current?.getBoundingClientRect().height ?? 0);
    choose(null);
    setNotice(null);
    change();
  }
  const wholeMonth = () => filter(() => setDays(new Set()));

  function book({ visit, key }: { visit: Visit; key: string }) {
    void run(async () => {
      try {
        const booked = await client.book(visit.slotId, key);
        if (booked.cancelledAt)
          return {
            kind: 'error',
            text: 'This visit was already cancelled. Check My visits.',
          };
        onBooked(booked);
        return null;
      } catch (cause) {
        // The booking may have gone through, so keep the time and its request ID for the retry.
        if (cause instanceof NetworkError)
          return {
            kind: 'error',
            text: 'The connection dropped before the booking was confirmed. Select Confirm booking again. The same request is reused, so you cannot book twice.',
          };
        choose(null);
        await refresh();
        const text = cause instanceof Error ? cause.message : 'Unable to book this visit.';
        return { kind: 'error', text: `${text} The open times were refreshed.` };
      }
    });
  }

  const chosenIsAvailable =
    !chosen || !!data?.entries.some((row) => row.slotId === chosen.visit.slotId);
  // Keep the previous results in place while the next month loads. They remain labelled with
  // their original month and cannot be booked until the new availability has arrived.
  const updating = !data && !error && !!cache && lastResults.current?.cache === cache;
  const displayed = updating ? lastResults.current : { month, days, rows, groups, incomplete };
  const shownMonth = displayed?.month ?? month;
  const shownDays = displayed?.days ?? days;
  const shownRows = displayed?.rows ?? rows;
  const shownGroups = displayed?.groups ?? groups;
  const shownIncomplete = displayed?.incomplete ?? incomplete;
  const heading = shownDays.size
    ? `Open times on ${plural(shownDays.size, 'selected date')}`
    : `Open times in ${monthLabel(shownMonth)}`;
  const summary = !data
    ? error
      ? 'Times could not be loaded'
      : `Loading ${monthLabel(month)}…`
    : `${monthLabel(month)}: ${plural(rows.length, 'open time')}` +
      (days.size ? ` on ${plural(days.size, 'selected date')}` : '') +
      (incomplete ? '. Some dates could not be loaded' : '');

  return (
    <>
      <section className="panel calendar-controls" aria-label="Search">
        <div className="control-grid">
          <label className="field">
            Specialty
            <select
              value={specialty}
              disabled={pending}
              onChange={(event) => filter(() => setSpecialty(event.target.value))}
            >
              <option value="">All specialties</option>
              {SPECIALTIES.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button secondary"
            disabled={pending || !days.size}
            onClick={wholeMonth}
          >
            Show whole month
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={pending || busy || !!error || !rows.length || !consent}
            onClick={() => results.current?.querySelector<HTMLElement>('.time-button')?.focus()}
          >
            Earliest available
          </button>
        </div>
        {!consent && (
          <p className="control-note">
            <Link to={PATHS.account}>Manage consent</Link> before booking a visit.
          </p>
        )}
      </section>

      {data?.problem && (
        <LoadProblem
          text={`${monthLabel(month)} is incomplete. ${data.problem}`}
          onRetry={() => void refresh()}
        />
      )}
      {error && <LoadProblem text={error} onRetry={() => void refresh()} />}

      <div className="search-layout">
        <section className="panel month-panel" aria-label="Month">
          <div className="calendar-nav">
            <button
              type="button"
              aria-label="Previous month"
              className="button secondary"
              disabled={pending || month <= monthOf(today)}
              onClick={() => goTo(shiftMonth(month, -1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={pending || month === monthOf(today)}
              onClick={() => goTo(monthOf(today))}
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next month"
              className="button secondary"
              disabled={pending}
              onClick={() => goTo(shiftMonth(month, 1))}
            >
              Next
            </button>
          </div>
          <h2>{monthLabel(month)}</h2>
          <MonthCalendar
            month={month}
            today={today}
            countOf={countOf}
            selected={days}
            busy={!data}
            disabled={pending}
            onMonth={(step) => goTo(shiftMonth(month, step))}
            onToggle={(day) =>
              filter(() =>
                setDays((old) => {
                  const next = new Set(old);
                  if (!next.delete(day)) next.add(day);
                  return next;
                }),
              )
            }
          />
          <p className="calendar-scroll-note">Scroll sideways to see the whole week.</p>
          <p className="control-note">Select dates to narrow the list. Nothing is booked yet.</p>
        </section>

        <div ref={results}>
          <CalendarNotice notice={notice} />
          {chosen && (
            <section className="panel booking-review" aria-labelledby="review-heading">
              <h2 id="review-heading" ref={review} tabIndex={-1}>
                Confirm your visit
              </h2>
              <dl>
                <dt>Doctor</dt>
                <dd>{chosen.visit.doctorName}</dd>
                <dt>Specialty</dt>
                <dd>{chosen.visit.specialty}</dd>
                <dt>Clinic</dt>
                <dd>{chosen.visit.address}</dd>
                <dt>Date</dt>
                <dd>{dateLabel(dayOf(chosen.visit))}</dd>
                <dt>Time</dt>
                <dd>
                  {slotLabel(chosen.visit.startsAt)}, Bucharest time (
                  {offsetLabel(chosen.visit.startsAt)})
                </dd>
                <dt>Duration</dt>
                <dd>30 minutes, in person</dd>
              </dl>
              <p>
                You can cancel at any time before the visit starts. Booking does not share your
                report.
              </p>
              {!busy && !error && !chosenIsAvailable && (
                <p className="message message-warning" role="alert">
                  This time could not be confirmed as available. Go back and choose another time.
                </p>
              )}
              <div className="calendar-actions">
                <button
                  type="button"
                  className="button primary"
                  disabled={pending || busy || !!error || !chosenIsAvailable}
                  onClick={() => book(chosen)}
                >
                  {pending ? 'Booking…' : 'Confirm booking'}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={pending}
                  onClick={() => {
                    const { slotId } = chosen.visit;
                    choose(null);
                    setNotice(null);
                    results.current
                      ?.querySelector<HTMLElement>(`[data-slot="${CSS.escape(slotId)}"]`)
                      ?.focus();
                  }}
                >
                  Go back
                </button>
              </div>
            </section>
          )}
          <section
            ref={resultsPanel}
            className="panel results-panel"
            aria-labelledby="results-heading"
            aria-busy={busy}
            style={!data && previousHeight ? { minHeight: previousHeight } : undefined}
          >
            <h2 id="results-heading">{heading}</h2>
            <p role={data || error || updating ? 'status' : undefined} className="results-summary">
              {summary}
            </p>
            {!data && !error && !updating && <Skeleton label={`Loading ${monthLabel(month)}…`} />}
            {(data || updating) && !shownRows.length && !shownIncomplete && (
              <EmptyState
                icon="calendar"
                title={
                  shownDays.size
                    ? 'No open times on the selected dates'
                    : `No open times left in ${monthLabel(shownMonth)}`
                }
                body={
                  shownDays.size
                    ? 'Other dates this month may still have times.'
                    : 'Try the next month or another specialty.'
                }
                action={
                  <div className="calendar-actions">
                    {shownDays.size > 0 ? (
                      <button
                        type="button"
                        className="button secondary"
                        disabled={busy}
                        onClick={wholeMonth}
                      >
                        Search the whole month
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button secondary"
                        disabled={busy}
                        onClick={() => goTo(shiftMonth(month, 1))}
                      >
                        See {monthLabel(shiftMonth(shownMonth, 1))}
                      </button>
                    )}
                    {specialty && (
                      <button
                        type="button"
                        className="button secondary"
                        disabled={busy}
                        onClick={() => filter(() => setSpecialty(''))}
                      >
                        Search all specialties
                      </button>
                    )}
                  </div>
                }
              />
            )}
            <div aria-busy={busy}>
              {shownGroups.map(({ day, doctors }) => (
                <section key={day} className="day-group" aria-labelledby={'day-' + day}>
                  <h3 id={'day-' + day}>{dateLabel(day)}</h3>
                  {doctors.map(([key, times]) => (
                    <div key={key} className="doctor-group">
                      <p>
                        <strong>{times[0].doctorName}</strong> · {times[0].specialty}
                      </p>
                      <p className="clinic">
                        <Icon name="home" size={14} />
                        <span>{times[0].address}</span>
                      </p>
                      <ul className="time-list">
                        {times.map((row) => (
                          <li key={row.slotId}>
                            <button
                              type="button"
                              className="button secondary time-button"
                              data-slot={row.slotId}
                              disabled={pending || busy || !!error || !consent}
                              aria-pressed={chosen?.visit.slotId === row.slotId}
                              aria-label={`${slotLabel(row.startsAt)}, ${dateLabel(day)}, ${row.doctorName}`}
                              onClick={() => {
                                setNotice(null);
                                choose({ visit: row, key: crypto.randomUUID() });
                              }}
                            >
                              {clockLabel(row.startsAt)}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
