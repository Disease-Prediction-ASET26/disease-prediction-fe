import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { LoadingView } from '../guards/LoadingView';
import { readPendingInvitation } from '../../application/pendingInvitation';
import { useInvitationPreview } from '../../application/useInvitationPreview';
import { Skeleton } from '../../components/ui/Skeleton';
import { ROLE_LABELS } from '../navigation';
import { PATHS, readRedirectTarget } from '../paths';

/**
 * `/login` — Hanko's `<hanko-auth>` handles sign-in and registration (email passcode, passkey,
 * Google). Once a session exists, return to the page the guard came from.
 */
export function LoginRoute() {
  const { status, client } = useAuth();
  const location = useLocation();
  const [elementsFailed, setElementsFailed] = useState(false);
  const [invitationToken] = useState(readPendingInvitation);
  const { state: invitation } = useInvitationPreview(invitationToken);
  const invited = invitation.status === 'success' ? invitation.data : null;

  useEffect(() => {
    let active = true;
    client.ensureElements().catch(() => {
      if (active) setElementsFailed(true);
    });
    return () => {
      active = false;
    };
  }, [client]);

  if (status === 'authenticated') {
    return <Navigate to={readRedirectTarget(location.state, PATHS.home)} replace />;
  }
  if (status === 'loading') return <LoadingView />;

  return (
    <main className="narrow-page auth-page" aria-labelledby="sign-in-title">
      <div className="auth-intro">
        <h1 id="sign-in-title">{invitationToken ? 'Join Pocket Doc' : 'Sign in'}</h1>
        <p className="lede">
          {invitationToken
            ? 'Sign in or create an account to accept your invitation.'
            : 'Sign in or create an account to check your symptoms. Your assessments are linked to your account.'}
        </p>
      </div>
      <section className="auth-panel" aria-label="Sign-in options">
        {elementsFailed ? (
          <div className="message message-error" role="alert">
            <p>Sign-in is unavailable right now. Please try again later.</p>
          </div>
        ) : invitationToken && invitation.status === 'loading' ? (
          <Skeleton label="Checking your invitation…" variant="detail" />
        ) : (
          <>
            {invited && (
              <div className="message" role="note">
                <p>
                  You are invited as {ROLE_LABELS[invited.role].toLowerCase()}. Create your account
                  with <strong>{invited.email}</strong>; a code to confirm it arrives by email.
                  Already have an account with this address? Choose <strong>Sign in</strong>{' '}
                  instead.
                </p>
              </div>
            )}
            {/* Most invitees are new to Pocket Doc, so start with registration; a login form would
                answer an unknown email with "not recognized". */}
            <hanko-auth
              key={invited ? 'registration' : 'login'}
              prefilled-email={invited?.email}
              mode={invited ? 'registration' : undefined}
            />
          </>
        )}
      </section>
    </main>
  );
}
