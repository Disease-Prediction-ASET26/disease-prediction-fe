import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/ui/Layout';
import { PATHS } from '../paths';

/**
 * Shown instead of every signed-in page while the account is deactivated (MDD Iteration 12c). The
 * backend refuses every request but `GET /api/me`, so this page explains why nothing works.
 */
export function AccountDeactivatedView() {
  const { logout, logoutPending } = useAuth();
  const navigate = useNavigate();
  const signOut = async () => {
    if (await logout()) await navigate(PATHS.home);
  };
  return (
    <main className="narrow-page">
      <PageHeader
        title="Your account is deactivated"
        description="An administrator has deactivated this account, so you cannot use Pocket Doc right now. Your data has not been deleted. Contact an administrator if you think this is a mistake."
      />
      <button
        type="button"
        className="button secondary"
        disabled={logoutPending}
        onClick={() => void signOut()}
      >
        Sign out
      </button>
    </main>
  );
}
