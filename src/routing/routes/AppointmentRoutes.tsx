import { useContext, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AppointmentContext } from '../../api/appointments';
import type { Notice } from '../../application/useCalendarAction';
import { useProfile } from '../../application/ProfileContext';
import { AvailabilitySearch } from '../../components/appointments/AvailabilitySearch';
import { DoctorSchedule } from '../../components/appointments/DoctorSchedule';
import { MyVisits } from '../../components/appointments/MyVisits';
import { PageHeader, EmptyState } from '../../components/ui/Layout';
import { SPECIALTIES } from '../../domain/admin';
import { clinicDate, monthOf } from '../../domain/clinicTime';
import './appointments.css';

function useAppointmentClient() {
  const client = useContext(AppointmentContext);
  if (!client) throw new Error('Missing appointment client');
  return client;
}

/** `/doctor/schedule` — publish availability and follow the week's visits. */
export function DoctorScheduleRoute() {
  const client = useAppointmentClient();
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
  return <DoctorSchedule client={client} />;
}

/** `/appointments` — the patient's visits, and the search that books a new one. */
export function AppointmentsRoute() {
  const client = useAppointmentClient();
  const { profile } = useProfile();
  const initial = useLocation().state as { find?: boolean; specialty?: string } | null;
  const [searching, setSearching] = useState(!!initial?.find);
  const [month, setMonth] = useState(() => monthOf(clinicDate(new Date())));
  const [notice, setNotice] = useState<Notice | null>(null);

  function show(search: boolean) {
    setNotice(null);
    setMonth(monthOf(clinicDate(new Date())));
    setSearching(search);
  }
  return (
    <main className="visits">
      <PageHeader
        title="Appointments"
        description="In-person visits · 30 minutes · Bucharest time"
      />
      <div className="view-switch" role="group" aria-label="View">
        {[false, true].map((search) => (
          <button
            key={String(search)}
            type="button"
            className={'button ' + (searching === search ? 'primary' : 'secondary')}
            aria-pressed={searching === search}
            onClick={() => show(search)}
          >
            {search ? 'Find a specialist' : 'My visits'}
          </button>
        ))}
      </div>
      {searching ? (
        <AvailabilitySearch
          client={client}
          consent={!!profile?.consentGranted}
          initialSpecialty={SPECIALTIES.find((name) => name === initial?.specialty) ?? ''}
          onBooked={(visit) => {
            setMonth(monthOf(clinicDate(new Date(visit.startsAt))));
            setNotice({ kind: 'success', text: 'Appointment confirmed.' });
            setSearching(false);
          }}
        />
      ) : (
        <MyVisits
          client={client}
          initialMonth={month}
          initialNotice={notice}
          onFind={() => show(true)}
        />
      )}
    </main>
  );
}
