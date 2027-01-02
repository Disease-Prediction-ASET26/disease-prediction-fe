import { Link } from 'react-router-dom';
import { useAdminOverview } from '../../../application/useAdmin';
import { Icon } from '../../../components/ui/Icon';
import { PageHeader } from '../../../components/ui/Layout';
import type { AdminOverview } from '../../../domain/admin';
import { PATHS } from '../../paths';
import { LoadMessages } from './common';

interface Stat {
  key: keyof AdminOverview;
  label: string;
  hint: string;
  to?: string;
}

const STATS: Stat[] = [
  { key: 'activePatients', label: 'Active patients', hint: 'Accounts that can use the app' },
  {
    key: 'verifiedDoctors',
    label: 'Verified doctors',
    hint: 'They receive reports',
    to: PATHS.adminDoctors,
  },
  {
    key: 'unverifiedDoctors',
    label: 'Waiting for verification',
    hint: 'Check their licence numbers',
    to: PATHS.adminDoctors,
  },
  { key: 'activeAdministrators', label: 'Administrators', hint: 'Active accounts' },
  {
    key: 'pendingInvitations',
    label: 'Pending invitations',
    hint: 'Links not used yet',
    to: PATHS.adminInvitations,
  },
  {
    key: 'deactivatedAccounts',
    label: 'Deactivated accounts',
    hint: 'Blocked, data kept',
    to: PATHS.adminUsers,
  },
  { key: 'assessmentsLast7Days', label: 'Assessments', hint: 'In the last 7 days' },
  {
    key: 'unroutedReports',
    label: 'Unrouted reports',
    hint: 'No verified doctor for the specialty',
  },
  {
    key: 'deniedAccessesLast7Days',
    label: 'Denied accesses',
    hint: 'In the last 7 days',
    to: PATHS.adminAudit,
  },
];

/** `/` for administrators: counts only, no personal data (`GET /api/admin/overview`). */
export function AdminDashboard() {
  const { state, reload } = useAdminOverview();
  return (
    <main>
      <PageHeader
        title="System overview"
        description="Accounts, invitations and access at a glance. No health data is shown here."
        action={
          <Link className="button primary" to={PATHS.adminInvitations}>
            <Icon name="plus" /> Invite someone
          </Link>
        }
      />
      <LoadMessages
        state={state}
        reload={reload}
        loadingText="Loading the overview…"
        variant="stats"
      />
      {state.status === 'success' && (
        <ul className="stat-grid admin-stats" aria-label="System overview">
          {STATS.map((stat) => (
            <li key={stat.key} className="stat">
              <div>
                <small>{stat.label}</small>
                <strong>{state.data[stat.key]}</strong>
                <p>
                  {stat.to ? (
                    <Link className="text-button" to={stat.to}>
                      {stat.hint} <Icon name="chevron" size={14} />
                    </Link>
                  ) : (
                    stat.hint
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
