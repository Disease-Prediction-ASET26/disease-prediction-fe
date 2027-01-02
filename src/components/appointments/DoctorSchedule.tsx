import { useCallback, useState } from 'react';
import type { AppointmentClient, Visit } from '../../api/appointments';
import { useCalendarAction } from '../../application/useCalendarAction';
import { useRefreshable } from '../../application/useRefreshable';
import { clinicDate, dateLabel, dayStart, mondayOf, shiftDay } from '../../domain/clinicTime';
import { Icon } from '../ui/Icon';
import { PageHeader } from '../ui/Layout';
import { Skeleton } from '../ui/Skeleton';
import { CalendarNotice, LoadProblem } from './CalendarNotice';
import { SlotPublisher } from './SlotPublisher';
import { VisitRow } from './VisitRow';

function useSchedule(client: AppointmentClient, first: string, days: number) {
  const load = useCallback(
    () => client.list('doctor/schedule', dayStart(first), dayStart(shiftDay(first, days)), ''),
    [client, first, days],
  );
  return useRefreshable(load, `doctor:schedule:${first}:${days}`);
}

export function DoctorSchedule({ client }: { client: AppointmentClient }) {
  const today = clinicDate(new Date());
  const [monday, setMonday] = useState(() => mondayOf(today));
  // The date being published is separate from the week on screen.
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState(0);
  const { pending, notice, setNotice, run } = useCalendarAction();
  const week = useSchedule(client, monday, 7);
  const publication = useSchedule(client, day, 1);

  function show(date: string) {
    setNotice(null);
    setMonday(mondayOf(date));
  }
  function add(date: string) {
    setNotice(null);
    if (date !== day) setDay(date);
    // A new value moves focus to the publisher, also when it is already open.
    setAdding((n) => n + 1);
  }
  function remove(row: Visit) {
    void run(async () => {
      try {
        if (row.appointmentId) await client.cancel(row.appointmentId);
        else await client.withdraw(row.slotId);
        return {
          kind: 'success',
          text: row.appointmentId ? 'Appointment cancelled.' : 'Slot withdrawn.',
        };
      } finally {
        await Promise.all([week.refresh(), publication.refresh()]);
      }
    });
  }

  const days = Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
  return (
    <main className="visits">
      <PageHeader
        title="Schedule"
        description="In-person visits · 30 minutes · Bucharest time"
        action={
          <button type="button" className="button primary" onClick={() => add(day)}>
            <Icon name="plus" size={16} /> Add slots
          </button>
        }
      />
      {adding > 0 && (
        <SlotPublisher
          client={client}
          focusKey={adding}
          day={day}
          onDay={setDay}
          data={publication.data}
          problem={publication.error}
          refreshing={publication.busy}
          refresh={publication.refresh}
          onPublished={() => void week.refresh()}
        />
      )}
      <CalendarNotice notice={notice} />
      {week.error && <LoadProblem text={week.error} onRetry={() => void week.refresh()} />}
      <section className="panel" aria-labelledby="week-heading">
        <div className="week-controls">
          <div className="calendar-nav">
            <button
              type="button"
              aria-label="Previous week"
              className="button secondary"
              disabled={pending}
              onClick={() => show(shiftDay(monday, -7))}
            >
              Previous
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={pending || monday === mondayOf(today)}
              onClick={() => show(today)}
            >
              This week
            </button>
            <button
              type="button"
              aria-label="Next week"
              className="button secondary"
              disabled={pending}
              onClick={() => show(shiftDay(monday, 7))}
            >
              Next
            </button>
          </div>
          <label className="field">
            Show the week of
            <input
              type="date"
              value={monday}
              min="1900-01-01"
              max="9998-12-31"
              disabled={pending}
              onChange={(event) => {
                if (event.target.value && event.target.validity.valid) show(event.target.value);
              }}
            />
          </label>
        </div>
        <h2 id="week-heading">Your week</h2>
        {!week.data && !week.error && <Skeleton label="Loading your week…" />}
        {week.data &&
          days.map((date) => {
            const rows = week.data?.entries.filter(
              (row) => clinicDate(new Date(row.startsAt)) === date,
            );
            return (
              <section key={date} className="day-group" aria-labelledby={'week-' + date}>
                <div className="day-head">
                  <h3 id={'week-' + date}>
                    {dateLabel(date)}
                    {date === today && ' · Today'}
                  </h3>
                  {date >= today && (
                    <button
                      type="button"
                      className="text-button"
                      aria-label={`Add slots on ${dateLabel(date)}`}
                      disabled={pending}
                      onClick={() => add(date)}
                    >
                      Add slots
                    </button>
                  )}
                </div>
                {rows?.length ? (
                  <ul className="rows">
                    {rows.map((row) => (
                      <VisitRow
                        key={row.appointmentId ?? row.slotId}
                        row={row}
                        doctor
                        pending={pending || week.busy || !!week.error}
                        onRemove={remove}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="control-note">No slots or visits.</p>
                )}
              </section>
            );
          })}
      </section>
    </main>
  );
}
