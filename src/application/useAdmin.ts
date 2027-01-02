import { useCallback } from 'react';
import { useAdminApiClient } from '../api/AdminApiContext';
import type {
  AdminOverview,
  AdminUser,
  AuditEvent,
  AuditQuery,
  Invitation,
  InvitationStatus,
  Page,
  UserQuery,
} from '../domain/admin';
import { useLoad } from './useLoad';

/** Loaders for the admin console pages (MDD Iteration 12c). `reload` refetches after a change. */

export function useAdminOverview() {
  const client = useAdminApiClient();
  const load = useCallback(() => client.getOverview(), [client]);
  return useLoad<AdminOverview>(load, 'overview', 'admin:overview');
}

export function useInvitations(status?: InvitationStatus) {
  const client = useAdminApiClient();
  const load = useCallback(() => client.listInvitations(status), [client, status]);
  return useLoad<Invitation[]>(
    load,
    `invitations:${status ?? 'all'}`,
    `admin:invitations:${status ?? 'all'}`,
  );
}

export function useAdminUsers(query: UserQuery) {
  const client = useAdminApiClient();
  const key = JSON.stringify(query);
  // The key holds every field of the query, so the loader changes exactly when the query does.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => client.listUsers(query), [client, key]);
  return useLoad<Page<AdminUser>>(load, `users:${key}`, `admin:users:${key}`);
}

export function useAuditEvents(query: AuditQuery) {
  const client = useAdminApiClient();
  const key = JSON.stringify(query);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => client.listAuditEvents(query), [client, key]);
  return useLoad<Page<AuditEvent>>(load, `audit:${key}`, `admin:audit:${key}`);
}
