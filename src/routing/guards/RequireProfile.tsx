import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useProfile } from '../../application/ProfileContext';
import { isDeactivated } from '../../domain/profile';
import type { RedirectLocationState } from '../paths';
import { PATHS } from '../paths';
import { AccountDeactivatedView } from './AccountDeactivatedView';
import { LoadingView } from './LoadingView';
import { ProfileLoadError } from './ProfileLoadError';

/**
 * Pathless layout route inside `RequireAuth`: children need a finished profile (onboarding) and an
 * active account.
 */
export function RequireProfile() {
  const { status, profile } = useProfile();
  const location = useLocation();

  if (status === 'none' || status === 'loading')
    return <LoadingView label="Loading your profile…" />;
  if (status === 'error') return <ProfileLoadError />;
  if (status === 'needs-onboarding') {
    const state: RedirectLocationState = { from: `${location.pathname}${location.search}` };
    return <Navigate to={PATHS.onboarding} replace state={state} />;
  }
  // MDD Iteration 12c: the backend refuses every request of a deactivated account.
  if (isDeactivated(profile)) return <AccountDeactivatedView />;
  return <Outlet />;
}
