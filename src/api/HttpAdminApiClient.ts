import type {
  AdminOverview,
  AdminUser,
  AuditEvent,
  AuditQuery,
  CreateInvitationRequest,
  Invitation,
  InvitationStatus,
  Page,
  UserQuery,
} from '../domain/admin';
import {
  isAdminOverview,
  isAdminUser,
  isAuditEvent,
  isInvitation,
  isPageOf,
} from '../domain/admin';
import type { AdminApiClient } from './AdminApiClient';
import { NetworkError } from './errors';
import { resolveApiBaseUrl } from './HttpAssessmentApiClient';
import { toProblemError } from './problem';

export const ADMIN_INVITATIONS_PATH = '/api/admin/invitations';
export const ADMIN_USERS_PATH = '/api/admin/users';
export const ADMIN_DOCTORS_PATH = '/api/admin/doctors';
export const ADMIN_AUDIT_PATH = '/api/admin/audit-events';
export const ADMIN_OVERVIEW_PATH = '/api/admin/overview';

const isInvitationList = (value: unknown): value is Invitation[] =>
  Array.isArray(value) && value.every(isInvitation);
const isUserPage = (value: unknown): value is Page<AdminUser> => isPageOf(value, isAdminUser);
const isAuditPage = (value: unknown): value is Page<AuditEvent> => isPageOf(value, isAuditEvent);

/** `?a=1&b=x` from the defined values only; empty when there are none. */
function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

const segment = (id: string) => encodeURIComponent(id);

/** Adapter: `AdminApiClient` over `fetch` (normally the authorized fetch). */
export class HttpAdminApiClient implements AdminApiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(fetchFn: typeof fetch, baseUrl: string = resolveApiBaseUrl()) {
    this.fetchFn = fetchFn;
    this.baseUrl = baseUrl;
  }

  listInvitations(status?: InvitationStatus): Promise<Invitation[]> {
    return this.request(
      `${ADMIN_INVITATIONS_PATH}${queryString({ status })}`,
      'GET',
      isInvitationList,
    );
  }

  createInvitation(request: CreateInvitationRequest): Promise<Invitation> {
    return this.request(ADMIN_INVITATIONS_PATH, 'POST', isInvitation, request);
  }

  resendInvitation(invitationId: string): Promise<Invitation> {
    return this.request(
      `${ADMIN_INVITATIONS_PATH}/${segment(invitationId)}/resend`,
      'POST',
      isInvitation,
    );
  }

  revokeInvitation(invitationId: string): Promise<Invitation> {
    return this.request(
      `${ADMIN_INVITATIONS_PATH}/${segment(invitationId)}/revoke`,
      'POST',
      isInvitation,
    );
  }

  listUsers(query: UserQuery): Promise<Page<AdminUser>> {
    const q = query.q?.trim();
    return this.request(
      `${ADMIN_USERS_PATH}${queryString({ ...query, q: q || undefined })}`,
      'GET',
      isUserPage,
    );
  }

  deactivateUser(userId: string, reason: string): Promise<AdminUser> {
    return this.request(`${ADMIN_USERS_PATH}/${segment(userId)}/deactivate`, 'POST', isAdminUser, {
      reason,
    });
  }

  reactivateUser(userId: string): Promise<AdminUser> {
    return this.request(`${ADMIN_USERS_PATH}/${segment(userId)}/reactivate`, 'POST', isAdminUser);
  }

  verifyDoctor(userId: string): Promise<AdminUser> {
    return this.request(`${ADMIN_DOCTORS_PATH}/${segment(userId)}/verify`, 'POST', isAdminUser);
  }

  listAuditEvents(query: AuditQuery): Promise<Page<AuditEvent>> {
    return this.request(`${ADMIN_AUDIT_PATH}${queryString({ ...query })}`, 'GET', isAuditPage);
  }

  getOverview(): Promise<AdminOverview> {
    return this.request(ADMIN_OVERVIEW_PATH, 'GET', isAdminOverview);
  }

  private async request<T>(
    path: string,
    method: 'GET' | 'POST',
    isBody: (value: unknown) => value is T,
    body?: unknown,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new NetworkError('We could not reach the server. Please try again.');
    }
    if (response.status >= 400 && response.status < 500) {
      throw await toProblemError(response);
    }
    if (!response.ok) {
      throw new NetworkError(
        'The server is unavailable right now. Please try again.',
        response.status,
      );
    }
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new NetworkError('The server sent an unreadable response.', response.status);
    }
    if (!isBody(parsed)) {
      throw new NetworkError('The server sent an unexpected response.', response.status);
    }
    return parsed;
  }
}
