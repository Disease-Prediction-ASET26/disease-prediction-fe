import type { FormEvent } from 'react';
import { useId, useState } from 'react';
import { useAdminApiClient } from '../../../api/AdminApiContext';
import { useProfile } from '../../../application/ProfileContext';
import { useAdminUsers } from '../../../application/useAdmin';
import { Icon } from '../../../components/ui/Icon';
import { Badge, EmptyState, PageHeader } from '../../../components/ui/Layout';
import type { AdminUser } from '../../../domain/admin';
import { formatDate } from '../../../domain/history';
import type { AccountStatus, Role } from '../../../domain/profile';
import { ROLES } from '../../../domain/profile';
import { ROLE_LABELS } from '../../navigation';
import { LoadMessages, Pager } from './common';
import { formatDateTime, messageOf } from './format';

const PAGE_SIZE = 20;

/**
 * `/admin/users` — every account with its role and status (MDD Iteration 12c). Administrators
 * deactivate and reactivate accounts here; nothing on this page is health data.
 */
export function AdminUsersRoute() {
  const id = useId();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<Role | 'ALL'>('ALL');
  const [status, setStatus] = useState<AccountStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(0);
  const { state, reload } = useAdminUsers({
    q: query || undefined,
    role: role === 'ALL' ? undefined : role,
    status: status === 'ALL' ? undefined : status,
    page,
    size: PAGE_SIZE,
  });

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(0);
    setQuery(search.trim());
  };

  return (
    <main>
      <PageHeader
        title="Users"
        description="Manage account access without seeing any health information. Deactivating keeps the account's data."
      />
      <form className="toolbar" role="search" onSubmit={submitSearch}>
        <div className="search">
          <Icon name="search" />
          <label htmlFor={`${id}-search`} className="visually-hidden">
            Search by name or email
          </label>
          <input
            id={`${id}-search`}
            type="search"
            placeholder="Search by name or email"
            maxLength={100}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <button type="submit" className="button secondary">
          Search
        </button>
        <label htmlFor={`${id}-role`} className="visually-hidden">
          Filter by role
        </label>
        <select
          id={`${id}-role`}
          value={role}
          onChange={(event) => {
            setPage(0);
            setRole(event.target.value as Role | 'ALL');
          }}
        >
          <option value="ALL">All roles</option>
          {ROLES.map((value) => (
            <option key={value} value={value}>
              {ROLE_LABELS[value]}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-status`} className="visually-hidden">
          Filter by status
        </label>
        <select
          id={`${id}-status`}
          value={status}
          onChange={(event) => {
            setPage(0);
            setStatus(event.target.value as AccountStatus | 'ALL');
          }}
        >
          <option value="ALL">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="DEACTIVATED">Deactivated</option>
        </select>
      </form>
      <section className="panel" aria-label="Accounts">
        <LoadMessages state={state} reload={reload} loadingText="Loading accounts…" />
        {state.status === 'success' &&
          (state.data.items.length === 0 ? (
            <EmptyState
              icon="users"
              title="No accounts found"
              body="Try another search or filter."
            />
          ) : (
            <>
              <p className="panel-message">
                {state.data.total} account{state.data.total === 1 ? '' : 's'}
              </p>
              <ul className="rows" aria-label="Accounts">
                {state.data.items.map((user) => (
                  <UserRow key={user.id} user={user} onChanged={reload} />
                ))}
              </ul>
              <Pager
                page={state.data.page}
                size={state.data.size}
                total={state.data.total}
                label="Account pages"
                onPage={setPage}
              />
            </>
          ))}
      </section>
    </main>
  );
}

function UserRow({ user, onChanged }: { user: AdminUser; onChanged: () => void }) {
  const client = useAdminApiClient();
  const { profile } = useProfile();
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSelf = profile?.id === user.id;
  const active = user.status === 'ACTIVE';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setConfirming(false);
      setReason('');
      onChanged();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  const deactivate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reason.trim() === '') return;
    void run(() => client.deactivateUser(user.id, reason.trim()));
  };

  return (
    <li>
      <div className="data-row admin-row">
        <span className="row-icon">
          <Icon
            name={user.role === 'DOCTOR' ? 'doctor' : user.role === 'ADMIN' ? 'shield' : 'user'}
          />
        </span>
        <span className="row-main">
          <strong>
            {user.fullName}
            {isSelf && ' (you)'}
          </strong>
          <small>
            {user.email} · {ROLE_LABELS[user.role]}
            {user.clinic && <> {user.clinic} </>}
            {user.specialty && ` · ${user.specialty}`} · joined {formatDate(user.createdAt)}
          </small>
          {!active && (
            <small>
              Deactivated{user.statusChangedAt && ` ${formatDateTime(user.statusChangedAt)}`}
              {user.statusReason && `: ${user.statusReason}`}
            </small>
          )}
        </span>
        <Badge tone={active ? 'green' : 'red'}>{active ? 'Active' : 'Deactivated'}</Badge>
        {!isSelf && (
          <span className="row-actions">
            {active ? (
              <button
                type="button"
                className="button secondary"
                disabled={busy || confirming}
                aria-label={`Deactivate ${user.fullName}`}
                onClick={() => setConfirming(true)}
              >
                Deactivate
              </button>
            ) : (
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                aria-label={`Reactivate ${user.fullName}`}
                onClick={() => void run(() => client.reactivateUser(user.id))}
              >
                Reactivate
              </button>
            )}
          </span>
        )}
      </div>
      {confirming && (
        <form
          className="inline-form"
          onSubmit={deactivate}
          aria-label={`Deactivate ${user.fullName}`}
          noValidate
        >
          <div className="field">
            <label htmlFor={`${id}-reason`}>Reason (shown to administrators only)</label>
            <input
              id={`${id}-reason`}
              type="text"
              maxLength={500}
              required
              value={reason}
              disabled={busy}
              onChange={(event) => setReason(event.target.value)}
            />
            {user.role === 'DOCTOR' && (
              <p className="field-hint">
                Their reports awaiting review go to another doctor of the same specialty, or back to
                the queue if there is none.
              </p>
            )}
          </div>
          <div className="form-actions">
            <button
              type="submit"
              className="button primary"
              disabled={busy || reason.trim() === ''}
            >
              {busy ? 'Deactivating…' : 'Confirm deactivation'}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                setReason('');
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && (
        <p className="row-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
