import { useState } from 'react';
import type { AppointmentClient, Visit } from '../../api/appointments';
import type { Notice } from '../../application/useCalendarAction';
import { useCalendarAction } from '../../application/useCalendarAction';
import { useMonthVisits } from '../../application/useMonthVisits';
import { clinicDate, monthLabel, monthOf, SLOT_MS, shiftMonth } from '../../domain/clinicTime';
import { EmptyState } from '../ui/Layout';
import { CalendarNotice, LoadProblem } from './CalendarNotice';
import { VisitRow } from './VisitRow';

export interface MyVisitsProps {
  client: AppointmentClient;
  initialMonth: string;
  initialNotice: Notice | null;
  onFind: () => void;
}

/** The patient's own visits by month: what is coming up, then history with cancellations. */
export function MyVisits({ client, initialMonth, initialNotice, onFind }: MyVisitsProps) {
  const [month, setMonth] = useState(initialMonth);
  const { pending, notice, setNotice, run } = useCalendarAction(initialNotice);
  const { data, refresh } = useMonthVisits(client, 'appointments', month);
  const thisMonth = monthOf(clinicDate(new Date()));

  function show(next: string) {
    setNotice(null);
    setMonth(next);
  }
  function cancel(row: Visit) {
    void run(async () => {
      try {
        await client.cancel(row.appointmentId ?? '');
        return { kind: 'success', text: 'Appointment cancelled.' };
      } finally {
        await refresh();
      }
    });
  }

  const upcoming = (row: Visit) =>
    !row.cancelledAt && Date.parse(row.startsAt) + SLOT_MS > Date.now();
  const sections = [
    { title: 'Upcoming', rows: data?.entries.filter(upcoming) ?? [] },
    { title: 'Past and cancelled', rows: data?.entries.filter((row) => !upcoming(row)) ?? [] },
  ].filter(({ rows }) => rows.length);
  return (
    <>
      <CalendarNotice notice={notice} />
      {data?.problem && (
        <LoadProblem
          text={`${monthLabel(month)} is incomplete. ${data.problem}`}
          onRetry={() => void refresh()}
        />
      )}
      <section className="panel visits-panel" aria-labelledby="visits-heading">
        <div className="calendar-nav">
          <button
            type="button"
            aria-label="Previous month"
            className="button secondary"
            disabled={pending}
            onClick={() => show(shiftMonth(month, -1))}
          >
            Previous
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={pending || month === thisMonth}
            onClick={() => show(thisMonth)}
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next month"
            className="button secondary"
            disabled={pending}
            onClick={() => show(shiftMonth(month, 1))}
          >
            Next
          </button>
        </div>
        <h2 id="visits-heading">Your visits in {monthLabel(month)}</h2>
        {!data && <p role="status">Loading your visits…</p>}
        {data && !sections.length && !data.problem && (
          <EmptyState
            icon="calendar"
            title={`No visits in ${monthLabel(month)}`}
            body="Visits you book appear here, including cancelled ones."
            action={
              <button type="button" className="button primary" onClick={onFind}>
                Find a time
              </button>
            }
          />
        )}
        {sections.map(({ title, rows }) => (
          <section key={title} aria-label={title}>
            <h3>{title}</h3>
            <ul className="rows">
              {rows.map((row) => (
                <VisitRow
                  key={`${row.appointmentId} ${row.cancelledAt}`}
                  row={row}
                  doctor={false}
                  pending={pending}
                  onRemove={cancel}
                />
              ))}
            </ul>
          </section>
        ))}
      </section>
    </>
  );
}
