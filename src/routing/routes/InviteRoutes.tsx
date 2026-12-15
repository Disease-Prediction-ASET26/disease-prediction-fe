import type { FormEvent } from 'react';
import { useId, useLayoutEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiProblemError } from '../../api/errors';
import { useProfile } from '../../application/ProfileContext';
import { useInvitationPreview } from '../../application/useInvitationPreview';
import { ROLE_LABELS } from '../navigation';
import {
  clearPendingInvitation,
  isInvitationToken,
  readPendingInvitation,
  savePendingInvitation,
} from '../../application/pendingInvitation';
import { PageHeader } from '../../components/ui/Layout';
import { LoadingView } from '../guards/LoadingView';
import { ProfileLoadError } from '../guards/ProfileLoadError';
import { PATHS } from '../paths';

/**
 * `/invite/:token` — the link in an invitation email (MDD Iteration 12c). Keeps the token for this
 * tab and moves on to `/invite/accept` at once, so the token leaves the address bar and the
 * history. Sign-in happens there if needed.
 */
export function InviteLinkRoute() {
  const { token } = useParams();
  const valid = isInvitationToken(token);
  // A layout effect runs before `<Navigate>`'s effect, so the token is stored before the
  // sign-in page reads it.
  useLayoutEffect(() => {
    if (valid) savePendingInvitation(token);
  }, [token, valid]);
  if (!valid) {
    return (
      <main className="narrow-page">
        <PageHeader
          title="This invitation link is not valid"
          description="Open the link from your invitation email again, or ask an administrator for a new invitation."
        />
      </main>
    );
  }
  return <Navigate to={PATHS.inviteAccept} replace />;
}

const PROBLEMS_THAT_END_THE_INVITATION = new Set(['invitation-invalid', 'account-exists']);

/**
 * `/invite/accept` — inside `RequireAuth`, outside `RequireProfile`: the invitee has a Hanko
 * session but no profile yet. `POST /api/me/invitation` creates a doctor or administrator profile.
 * The role comes from `POST /api/invitations/lookup`; only doctors are asked for a licence
 * number. If the lookup fails, the field is shown and the backend decides.
 */
export function AcceptInvitationRoute() {
  const { status, profile, acceptInvitation } = useProfile();
  const navigate = useNavigate();
  const id = useId();
  const [token, setToken] = useState(readPendingInvitation);
  const [fullName, setFullName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { state: preview } = useInvitationPreview(token);
  const invitedRole = preview.status === 'success' ? (preview.data?.role ?? null) : null;
  const isDoctor = invitedRole !== 'ADMIN';

  if (status === 'none' || status === 'loading') return <LoadingView />;
  if (status === 'error') return <ProfileLoadError />;

  if (status === 'ready' && profile) {
    return (
      <main className="narrow-page">
        <PageHeader
          title="Your account already has a profile"
          description="An invitation creates a new doctor or administrator account. Sign in with the email address the invitation was sent to, using an account that has not been set up yet."
        />
        <Link className="button primary" to={PATHS.home} onClick={() => clearPendingInvitation()}>
          Go to your overview
        </Link>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="narrow-page">
        <PageHeader
          title="No invitation to accept"
          description={
            error ?? 'Open the link from your invitation email again to accept the invitation.'
          }
        />
      </main>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await acceptInvitation({
        token,
        ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
        ...(licenseNumber.trim() ? { licenseNumber: licenseNumber.trim() } : {}),
      });
      clearPendingInvitation();
      await navigate(PATHS.home, { replace: true });
    } catch (failure) {
      const message =
        failure instanceof Error ? failure.message : 'The invitation could not be accepted.';
      if (
        failure instanceof ApiProblemError &&
        PROBLEMS_THAT_END_THE_INVITATION.has(failure.code)
      ) {
        clearPendingInvitation();
        setToken(null);
      }
      setError(message);
      setSubmitting(false);
    }
  };

  return (
    <main className="narrow-page onboarding-page">
      <h1>Accept your invitation</h1>
      <p className="lede">
        {invitedRole
          ? `You were invited to join Pocket Doc as ${ROLE_LABELS[invitedRole].toLowerCase()}.`
          : 'You were invited to join Pocket Doc as a doctor or an administrator.'}
      </p>
      {preview.status === 'error' && (
        <div className="message message-error" role="alert">
          <p>{preview.message}</p>
        </div>
      )}
      <form
        className="form-card"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
        aria-busy={submitting}
      >
        <div className="field">
          <label htmlFor={`${id}-name`}>Full name (optional)</label>
          <input
            id={`${id}-name`}
            type="text"
            autoComplete="name"
            maxLength={255}
            value={fullName}
            disabled={submitting}
            aria-describedby={`${id}-name-hint`}
            onChange={(event) => setFullName(event.target.value)}
          />
          <p id={`${id}-name-hint`} className="field-hint">
            Leave empty to keep the name the administrator entered.
          </p>
        </div>
        {isDoctor && (
          <div className="field">
            <label htmlFor={`${id}-license`}>Licence number</label>
            <input
              id={`${id}-license`}
              type="text"
              autoComplete="off"
              maxLength={64}
              required
              value={licenseNumber}
              disabled={submitting}
              aria-describedby={`${id}-license-hint`}
              onChange={(event) => setLicenseNumber(event.target.value)}
            />
            <p id={`${id}-license-hint`} className="field-hint">
              An administrator checks it before patient reports reach you.
            </p>
          </div>
        )}
        <div className="form-actions">
          <button
            type="submit"
            disabled={submitting || (invitedRole === 'DOCTOR' && licenseNumber.trim() === '')}
          >
            {submitting ? 'Accepting…' : 'Accept invitation'}
          </button>
        </div>
      </form>
      {error && (
        <div className="message message-error" role="alert">
          <p>{error}</p>
        </div>
      )}
    </main>
  );
}
