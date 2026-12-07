import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdminApiClient } from '../../../api/AdminApiContext';
import { useAdminUsers } from '../../../application/useAdmin';
import { Icon } from '../../../components/ui/Icon';
import { Badge, EmptyState, PageHeader } from '../../../components/ui/Layout';
import type { AdminUser } from '../../../domain/admin';
import { formatDate } from '../../../domain/history';
import { PATHS } from '../../paths';
import { LoadMessages, Pager } from './common';
import { messageOf } from './format';

const PAGE_SIZE = 20;

/**
 * `/admin/doctors` — doctor accounts and their licence verification (MDD Iteration 12c). Only
 * active, verified doctors receive reports.
 */
export function AdminDoctorsRoute() {
  const [page, setPage] = useState(0);
  const { state, reload } = useAdminUsers({ role: 'DOCTOR', page, size: PAGE_SIZE });

  return (
    <main>
      <PageHeader
        title="Doctors"
        description="Check each doctor's licence number before verifying. Only verified doctors receive patient reports."
        action={
          <Link className="button primary" to={PATHS.adminInvitations}>
            <Icon name="plus" /> Invite a doctor
          </Link>
        }
      />
      <section className="panel" aria-label="Doctors">
        <LoadMessages state={state} reload={reload} loadingText="Loading doctors…" />
        {state.status === 'success' &&
          (state.data.items.length === 0 ? (
            <EmptyState
              icon="doctor"
              title="No doctors yet"
              body="Doctors appear here once they accept their invitation."
            />
          ) : (
            <>
              <ul className="rows" aria-label="Doctors">
                {state.data.items.map((doctor) => (
                  <DoctorRow key={doctor.id} doctor={doctor} onChanged={reload} />
                ))}
              </ul>
              <Pager
                page={state.data.page}
                size={state.data.size}
                total={state.data.total}
                label="Doctor pages"
                onPage={setPage}
              />
            </>
          ))}
      </section>
    </main>
  );
}

function DoctorRow({ doctor, onChanged }: { doctor: AdminUser; onChanged: () => void }) {
  const client = useAdminApiClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verified = doctor.doctorVerified === true;
  const active = doctor.status === 'ACTIVE';

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.verifyDoctor(doctor.id);
      onChanged();
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <li>
      <div className="data-row admin-row">
        <span className="row-icon">
          <Icon name="doctor" />
        </span>
        <span className="row-main">
          <strong>{doctor.fullName}</strong>
          <small>
            {doctor.email} · {doctor.specialty ?? 'No specialty'} · joined{' '}
            {formatDate(doctor.createdAt)}
          </small>
          <small>Licence number: {doctor.licenseNumber ?? 'not given'}</small>
        </span>
        {!active && <Badge tone="red">Deactivated</Badge>}
        <Badge tone={verified ? 'green' : 'yellow'}>
          {verified ? 'Verified' : 'Waiting for verification'}
        </Badge>
        {!verified && (
          <span className="row-actions">
            <button
              type="button"
              className="button primary"
              disabled={busy}
              aria-label={`Verify ${doctor.fullName}`}
              onClick={() => void verify()}
            >
              <Icon name="check" /> Verify
            </button>
          </span>
        )}
      </div>
      {error && (
        <p className="row-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
