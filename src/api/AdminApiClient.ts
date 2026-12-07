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

/**
 * Port for the administrator API (`/api/admin/**`, MDD Iteration 12c). Implementations reject
 * with `ApiProblemError` (4xx with a problem code) or `NetworkError` (network, 5xx, bad response).
 */
export interface AdminApiClient {
  listInvitations(status?: InvitationStatus): Promise<Invitation[]>;
  createInvitation(request: CreateInvitationRequest): Promise<Invitation>;
  resendInvitation(invitationId: string): Promise<Invitation>;
  revokeInvitation(invitationId: string): Promise<Invitation>;
  listUsers(query: UserQuery): Promise<Page<AdminUser>>;
  deactivateUser(userId: string, reason: string): Promise<AdminUser>;
  reactivateUser(userId: string): Promise<AdminUser>;
  verifyDoctor(userId: string): Promise<AdminUser>;
  listAuditEvents(query: AuditQuery): Promise<Page<AuditEvent>>;
  getOverview(): Promise<AdminOverview>;
}
