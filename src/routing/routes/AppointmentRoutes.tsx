import { useCallback, useContext, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AppointmentContext } from '../../api/appointments';
import type { View, Visit } from '../../api/appointments';
import { ApiProblemError } from '../../api/errors';
import { useProfile } from '../../application/ProfileContext';
import { useLoad } from '../../application/useLoad';
import { PageHeader, EmptyState } from '../../components/ui/Layout';
import { SPECIALTIES } from '../../domain/admin';
import { clinicDate, clinicTimes, shiftDay, timeLabel } from '../../domain/clinicTime';
import { PATHS } from '../paths';
import './appointments.css';

export function DoctorScheduleRoute() {
  const { profile } = useProfile();
  if (profile?.doctorVerified === false)
    return (
      <main>
        <PageHeader title="Schedule" />
        <section className="panel">
          <EmptyState
            title="Waiting for verification"
            body="An administrator must verify your licence before you can publish availability."
          />
        </section>
      </main>
    );
  return <Calendar doctor />;
}
export function AppointmentsRoute() {
  return <Calendar doctor={false} />;
}

function Calendar({ doctor }: { doctor: boolean }) {
  const client = useContext(AppointmentContext);
  if (!client) throw new Error('Missing appointment client');
  const { profile } = useProfile();
  const location = useLocation();
  const initial = location.state as { find?: boolean; specialty?: string } | null;
  const [view, setView] = useState<View>(
    doctor ? 'doctor/schedule' : initial?.find ? 'availability' : 'appointments',
  );
  const [specialty, setSpecialty] = useState<string>(
    SPECIALTIES.find((s) => s === initial?.specialty) ?? '',
  );
  const [day, setDay] = useState(() => clinicDate(new Date()));
  const [selected, select] = useState<{ visit: Visit; key: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const search = view === 'availability';
  const times = clinicTimes(day);
  const from = times[0];
  const to = clinicTimes(shiftDay(day, 7))[0];
  const load = useCallback(
    () => client.list(view, from, to, specialty),
    [client, view, from, to, specialty],
  );
  const { state, reload } = useLoad(load, view);
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);
  const data = state.status === 'success' ? state.data : null;
  function reset() {
    select(null);
    setError('');
    setMessage('');
  }
  async function save(change: () => Promise<unknown>, success: string, showVisits = false) {
    setPending(true);
    setError('');
    setMessage('');
    try {
      await change();
      select(null);
      setMessage(success);
      if (showVisits) setView('appointments');
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update the schedule.');
      if (e instanceof ApiProblemError) {
        select(null);
        reload();
      }
    } finally {
      setPending(false);
    }
  }
  const title = doctor ? 'Schedule' : 'Appointments';
  const availableTimes = times.filter(
    (t) =>
      Date.parse(t) > Date.now() &&
      !data?.entries.some((row) => !row.cancelledAt && Date.parse(row.startsAt) === Date.parse(t)),
  );
  return (
    <main className="visits">
      <PageHeader title={title} description="In-person visits · 30 minutes · Iași time" />
      <section className="panel" aria-label="Calendar controls">
        {!doctor && (
          <div className="visit-actions">
            {(['appointments', 'availability'] as const).map((v) => (
              <button
                key={v}
                className={'button ' + (view === v ? 'primary' : 'secondary')}
                aria-pressed={view === v}
                disabled={pending}
                onClick={() => {
                  reset();
                  setView(v);
                }}
              >
                {v === 'appointments' ? 'My visits' : 'Find a specialist'}
              </button>
            ))}
          </div>
        )}
        <div className="visit-actions">
          <button
            className="button secondary"
            disabled={pending}
            onClick={() => {
              reset();
              setDay(shiftDay(day, -7));
            }}
          >
            Previous week
          </button>
          <label className="field">
            Week starting
            <input
              type="date"
              value={day}
              min="1900-01-01"
              max="9998-12-31"
              disabled={pending}
              onChange={(e) => {
                if (e.target.value && e.target.validity.valid) {
                  reset();
                  setDay(e.target.value);
                }
              }}
            />
          </label>
          <button
            className="button secondary"
            disabled={pending}
            onClick={() => {
              reset();
              setDay(shiftDay(day, 7));
            }}
          >
            Next week
          </button>
          {search && (
            <label className="field">
              Specialty
              <select
                value={specialty}
                disabled={pending}
                onChange={(e) => {
                  reset();
                  setSpecialty(e.target.value);
                }}
              >
                <option value="">All specialties</option>
                {SPECIALTIES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {doctor && data?.clinic && (
          <form
            className="visit-actions"
            onSubmit={(e) => {
              e.preventDefault();
              const value = new FormData(e.currentTarget).get('time');
              if (typeof value === 'string' && value)
                void save(() => client.publish(value), 'Time published.');
            }}
          >
            <label className="field">
              Publish on {day}
              <select name="time" required key={day} disabled={pending || !availableTimes.length}>
                <option value="">
                  {availableTimes.length ? 'Choose a time' : 'No remaining times'}
                </option>
                {availableTimes.map((t) => (
                  <option key={t} value={t}>
                    {timeLabel(t)}
                  </option>
                ))}
              </select>
            </label>
            <button className="button primary" disabled={pending || !availableTimes.length}>
              Publish slot
            </button>
            <span>{data.clinic}</span>
          </form>
        )}
        {search && !profile?.consentGranted && (
          <p>
            <Link to={PATHS.account}>Manage consent</Link> before booking a visit.
          </p>
        )}
      </section>
      {message && (
        <p role="status" className="message">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="message message-error">
          {error}
        </p>
      )}
      {state.status === 'loading' && <p role="status">Loading calendar…</p>}
      {state.status === 'error' && (
        <p role="alert">
          {state.message}{' '}
          <button className="button secondary" onClick={reload}>
            Retry
          </button>
        </p>
      )}
      {data && (
        <section className="panel" aria-label="Calendar">
          <h2>{doctor ? 'Your week' : search ? 'Available times' : 'Your visits'}</h2>
          {!data.entries.length && (
            <p>
              {search
                ? 'No times found. Try another week or specialty.'
                : 'No visits scheduled for this week.'}
            </p>
          )}
          <ul className="rows">
            {data.entries.map((row) => {
              const id = row.appointmentId ?? row.slotId;
              const booked = !!row.appointmentId;
              const future = Date.parse(row.startsAt) > Date.now();
              const action = search
                ? 'Book visit'
                : booked
                  ? 'Cancel appointment'
                  : 'Withdraw slot';
              const confirming =
                selected && (selected.visit.appointmentId ?? selected.visit.slotId) === id;
              return (
                <li key={id} className="visit-row">
                  <div>
                    <strong>
                      {doctor
                        ? (row.patientName ?? 'Open slot')
                        : row.doctorName + ' · ' + row.specialty}
                    </strong>
                    <p>
                      <time dateTime={row.startsAt}>
                        {clinicDate(new Date(row.startsAt))} · {timeLabel(row.startsAt)}
                      </time>
                    </p>
                    <small>{row.address}</small>
                    {row.cancelledAt ? (
                      <p>
                        Cancelled by {row.cancelledBy?.toLowerCase()} on{' '}
                        {clinicDate(new Date(row.cancelledAt))}
                      </p>
                    ) : (
                      booked && (
                        <p>
                          {future
                            ? 'Confirmed'
                            : Date.parse(row.startsAt) + 1800000 > Date.now()
                              ? 'In progress'
                              : 'Past visit'}
                        </p>
                      )
                    )}
                  </div>
                  {!row.cancelledAt &&
                    future &&
                    (!search || profile?.consentGranted) &&
                    (confirming ? (
                      <div>
                        {search && (
                          <p>
                            Booking does not share your report. You can cancel before the visit
                            starts.
                          </p>
                        )}
                        <div className="visit-actions">
                          <button
                            className="button primary"
                            disabled={pending}
                            onClick={() => {
                              if (search)
                                void save(
                                  async () => {
                                    const result = await client.book(row.slotId, selected.key);
                                    if (result.cancelledAt)
                                      throw new Error(
                                        'This visit was already cancelled. Check My visits.',
                                      );
                                  },
                                  'Appointment confirmed.',
                                  true,
                                );
                              else if (row.appointmentId)
                                void save(() => client.cancel(id), 'Appointment cancelled.');
                              else void save(() => client.withdraw(id), 'Slot withdrawn.');
                            }}
                          >
                            {search
                              ? 'Confirm booking'
                              : booked
                                ? 'Confirm cancellation'
                                : 'Confirm withdrawal'}
                          </button>
                          <button className="button secondary" disabled={pending} onClick={reset}>
                            Go back
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        className="button secondary"
                        disabled={pending}
                        onClick={() => {
                          reset();
                          select({ visit: row, key: crypto.randomUUID() });
                        }}
                      >
                        {action}
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
