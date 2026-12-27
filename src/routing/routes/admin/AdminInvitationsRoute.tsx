import type { FormEvent } from 'react';
import { useId, useState } from 'react';
import { useAdminApiClient } from '../../../api/AdminApiContext';
import { useInvitations } from '../../../application/useAdmin';
import { Icon } from '../../../components/ui/Icon';
import type { BadgeTone } from '../../../components/ui/Layout';
import { Badge, EmptyState, PageHeader } from '../../../components/ui/Layout';
import type {
  Invitation,
  InvitationRole,
  InvitationStatus,
  Specialty,
} from '../../../domain/admin';
import { INVITATION_STATUSES, SPECIALTIES, invitationStatusLabel } from '../../../domain/admin';
import { formatDate } from '../../../domain/history';
import { ROLE_LABELS } from '../../navigation';
import { LoadMessages } from './common';
import { formatDateTime, messageOf } from './format';

const STATUS_TONES: Record<InvitationStatus, BadgeTone> = {
  PENDING: 'blue',
  EXPIRED: 'yellow',
  ACCEPTED: 'green',
  REVOKED: 'neutral',
};

/**
 * `/admin/invitations` — invite a doctor or another administrator, and resend or revoke pending
 * invitations (MDD Iteration 12c). The link is only in the email; this page never sees it.
 */
const DEMO_CLINICS = [
  'Demo Clinic Copou, Strada Exemplu 1, Iași (fictional)',
  'Demo Clinic Centru, Piața Exemplu 2, Iași (fictional)',
  'Demo Clinic Păcurari, Aleea Exemplu 3, Iași (fictional)',
] as const;

export function AdminInvitationsRoute() {
  const [status, setStatus] = useState<InvitationStatus | 'ALL'>('ALL');
  const { state, reload } = useInvitations(status === 'ALL' ? undefined : status);
  const statusId = useId();

  return (
    <main>
      <PageHeader
        title="Invitations"
        description="Doctors and administrators join by invitation. The link works once and expires after 7 days."
      />
      <InviteForm onInvited={reload} />
      <section className="panel" aria-labelledby="invitations-heading">
        <div className="panel-head">
          <div>
            <h2 id="invitations-heading">Sent invitations</h2>
            <p>Newest first. Resending sends a new link; the old one stops working.</p>
          </div>
          <div>
            <label htmlFor={statusId} className="visually-hidden">
              Filter by status
            </label>
            <select
              id={statusId}
              value={status}
              onChange={(event) => setStatus(event.target.value as InvitationStatus | 'ALL')}
            >
              <option value="ALL">All statuses</option>
              {INVITATION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {invitationStatusLabel(value)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <LoadMessages state={state} reload={reload} loadingText="Loading invitations…" />
        {state.status === 'success' &&
          (state.data.length === 0 ? (
            <EmptyState
              icon="mail"
              title="No invitations"
              body="Invitations you send appear here with their status."
            />
          ) : (
            <ul className="rows" aria-label="Invitations">
              {state.data.map((invitation) => (
                <InvitationRow key={invitation.id} invitation={invitation} onChanged={reload} />
              ))}
            </ul>
          ))}
      </section>
    </main>
  );
}

function InviteForm({ onInvited }: { onInvited: () => void }) {
  const client = useAdminApiClient();
  const id = useId();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<InvitationRole>('DOCTOR');
  const [clinic, setClinic] = useState<string>(DEMO_CLINICS[0]);
  const [customClinic, setCustomClinic] = useState('');
  const address = clinic || customClinic.trim();
  const [specialty, setSpecialty] = useState<Specialty | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const canSubmit =
    email.trim() !== '' &&
    fullName.trim() !== '' &&
    (role === 'ADMIN' || (specialty !== '' && address !== '')) &&
    !submitting;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    setSentTo(null);
    try {
      const invitation = await client.createInvitation({
        email: email.trim(),
        fullName: fullName.trim(),
        role,
        ...(role === 'DOCTOR' && specialty !== '' ? { specialty, clinic: address } : {}),
      });
      setSentTo(invitation.email);
      setEmail('');
      setFullName('');
      setSpecialty('');
      setClinic(DEMO_CLINICS[0]);
      setCustomClinic('');
      onInvited();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="panel" aria-labelledby={`${id}-heading`}>
      <div className="panel-head">
        <div>
          <h2 id={`${id}-heading`}>Invite someone</h2>
          <p>They sign in with this email address to accept.</p>
        </div>
      </div>
      <form
        className="form-card admin-form"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
        aria-busy={submitting}
      >
        <div className="field">
          <label htmlFor={`${id}-role`}>Role</label>
          <select
            id={`${id}-role`}
            value={role}
            disabled={submitting}
            onChange={(event) => setRole(event.target.value as InvitationRole)}
          >
            <option value="DOCTOR">Doctor</option>
            <option value="ADMIN">Administrator</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-email`}>Email</label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="off"
            maxLength={320}
            required
            value={email}
            disabled={submitting}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-name`}>Full name</label>
          <input
            id={`${id}-name`}
            type="text"
            autoComplete="off"
            maxLength={255}
            required
            value={fullName}
            disabled={submitting}
            onChange={(event) => setFullName(event.target.value)}
          />
        </div>
        {role === 'DOCTOR' && (
          <div className="field">
            <label htmlFor={`${id}-specialty`}>Specialty</label>
            <select
              id={`${id}-specialty`}
              value={specialty}
              required
              disabled={submitting}
              aria-describedby={`${id}-specialty-hint`}
              onChange={(event) => setSpecialty(event.target.value as Specialty | '')}
            >
              <option value="">Choose a specialty</option>
              {SPECIALTIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
            <p id={`${id}-specialty-hint`} className="field-hint">
              Reports are routed to doctors by this specialty.
            </p>
          </div>
        )}
        {role === 'DOCTOR' && (
          <>
            <div className="field">
              <label htmlFor={id + '-clinic'}>Clinic</label>
              <select
                id={id + '-clinic'}
                value={clinic}
                onChange={(event) => setClinic(event.target.value)}
                disabled={submitting}
              >
                {DEMO_CLINICS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
                <option value="">Enter another clinic</option>
              </select>
              <p className="field-hint">
                Patients see this location before booking. Use a demo clinic only for testing.
              </p>
            </div>
            {!clinic && (
              <div className="field">
                <label htmlFor={id + '-address'}>Public clinic name and address</label>
                <input
                  id={id + '-address'}
                  value={customClinic}
                  maxLength={255}
                  required
                  disabled={submitting}
                  onChange={(event) => setCustomClinic(event.target.value)}
                />
              </div>
            )}
          </>
        )}
        <div className="form-actions">
          <button type="submit" className="button primary" disabled={!canSubmit}>
            <Icon name="mail" /> {submitting ? 'Sending…' : 'Send invitation'}
          </button>
        </div>
      </form>
      {sentTo && (
        <p className="message" role="status">
          Invitation sent to {sentTo}.
        </p>
      )}
      {error && (
        <div className="message message-error" role="alert">
          <p>{error}</p>
        </div>
      )}
    </section>
  );
}

function InvitationRow({
  invitation,
  onChanged,
}: {
  invitation: Invitation;
  onChanged: () => void;
}) {
  const client = useAdminApiClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = invitation.status === 'PENDING' || invitation.status === 'EXPIRED';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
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
          <Icon name={invitation.role === 'DOCTOR' ? 'doctor' : 'shield'} />
        </span>
        <span className="row-main">
          <strong>{invitation.fullName}</strong>
          <small>
            {invitation.email} · {ROLE_LABELS[invitation.role]}
            {invitation.specialty && ` · ${invitation.specialty}`}
          </small>
          <small>
            {invitation.clinic && (
              <>
                {invitation.clinic}
                <br />
              </>
            )}{' '}
            Sent {formatDate(invitation.createdAt)}
            {invitation.status === 'ACCEPTED' && invitation.acceptedAt
              ? ` · accepted ${formatDateTime(invitation.acceptedAt)}`
              : ` · link expires ${formatDateTime(invitation.expiresAt)}`}
            {!invitation.invitedBy && ' · first administrator'}
          </small>
        </span>
        <Badge tone={STATUS_TONES[invitation.status]}>
          {invitationStatusLabel(invitation.status)}
        </Badge>
        {open && (
          <span className="row-actions">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              aria-label={`Resend invitation to ${invitation.email}`}
              onClick={() => void run(() => client.resendInvitation(invitation.id))}
            >
              Resend
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              aria-label={`Revoke invitation to ${invitation.email}`}
              onClick={() => void run(() => client.revokeInvitation(invitation.id))}
            >
              Revoke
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
