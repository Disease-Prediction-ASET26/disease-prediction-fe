import type { AccountStatus, Role } from './profile';
import { ACCOUNT_STATUSES, ROLES } from './profile';

/**
 * TypeScript mirror of the backend contract `openapi/admin-api.yaml` (MDD Iteration 12c). None of
 * these types carries health data.
 */

export const INVITATION_ROLES = ['DOCTOR', 'ADMIN'] as const;
export type InvitationRole = (typeof INVITATION_ROLES)[number];

/** EXPIRED is derived by the backend: a pending invitation whose link has run out. */
export const INVITATION_STATUSES = ['PENDING', 'EXPIRED', 'ACCEPTED', 'REVOKED'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/**
 * The prediction service's specialties. Report routing compares them exactly, so the invite form
 * offers this list instead of free text.
 */
export const SPECIALTIES = [
  'Allergy & Immunology',
  'Cardiology',
  'Dermatology',
  'Endocrinology',
  'Gastroenterology',
  'General Medicine',
  'Hepatology',
  'Infectious Disease',
  'Neurology',
  'Orthopedics',
  'Pulmonology',
  'Rheumatology',
  'Urology',
  'Vascular Surgery',
] as const;
export type Specialty = (typeof SPECIALTIES)[number];

export interface Invitation {
  id: string;
  email: string;
  fullName: string;
  role: InvitationRole;
  clinic?: string | null;
  specialty?: Specialty | null;
  status: InvitationStatus;
  /** Empty for the bootstrap invitation of the first administrator. */
  invitedBy?: string | null;
  createdAt: string;
  expiresAt: string;
  acceptedAt?: string | null;
  acceptedUserId?: string | null;
}

export interface CreateInvitationRequest {
  email: string;
  fullName: string;
  role: InvitationRole;
  clinic?: string | null;
  specialty?: Specialty;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: AccountStatus;
  createdAt: string;
  /** Why the account is deactivated; empty while active. */
  statusReason?: string | null;
  statusChangedAt?: string | null;
  clinic?: string | null;
  specialty?: string | null;
  licenseNumber?: string | null;
  doctorVerified?: boolean | null;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface UserQuery {
  role?: Role;
  status?: AccountStatus;
  q?: string;
  page?: number;
  size?: number;
}

export const AUDIT_ACTIONS = ['READ', 'CREATE', 'UPDATE'] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_RESOURCE_TYPES = [
  'PATIENT_PROFILE',
  'CONSENT',
  'ASSESSMENT',
  'REPORT',
  'INVITATION',
  'USER_ACCOUNT',
  'SLOT',
  'APPOINTMENT',
  'ACCESS_AUDIT',
] as const;
export type AuditResourceType = (typeof AUDIT_RESOURCE_TYPES)[number];

export const AUDIT_OUTCOMES = ['ALLOWED', 'DENIED', 'FAILED'] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

/** One access to personal data: ids, codes and the role only. */
export interface AuditEvent {
  id: string;
  occurredAt: string;
  actorUserId?: string | null;
  actorRole?: Role | null;
  action: AuditAction;
  resourceType: AuditResourceType;
  resourceId?: string | null;
  outcome: AuditOutcome;
  reasonCode?: string | null;
}

export interface AuditQuery {
  actorUserId?: string;
  action?: AuditAction;
  resourceType?: AuditResourceType;
  outcome?: AuditOutcome;
  page?: number;
  size?: number;
}

export interface AdminOverview {
  activePatients: number;
  verifiedDoctors: number;
  unverifiedDoctors: number;
  activeAdministrators: number;
  deactivatedAccounts: number;
  pendingInvitations: number;
  assessmentsLast7Days: number;
  unroutedReports: number;
  deniedAccessesLast7Days: number;
}

const INVITATION_STATUS_LABELS: Record<InvitationStatus, string> = {
  PENDING: 'Pending',
  EXPIRED: 'Expired',
  ACCEPTED: 'Accepted',
  REVOKED: 'Revoked',
};

export function invitationStatusLabel(status: InvitationStatus): string {
  return INVITATION_STATUS_LABELS[status];
}

const RESOURCE_LABELS: Record<AuditResourceType, string> = {
  PATIENT_PROFILE: 'Patient profile',
  CONSENT: 'Consent',
  ASSESSMENT: 'Assessment',
  REPORT: 'Report',
  INVITATION: 'Invitation',
  USER_ACCOUNT: 'User account',
  SLOT: 'Availability slot',
  APPOINTMENT: 'Appointment',
  ACCESS_AUDIT: 'Access audit',
};

export function resourceTypeLabel(type: AuditResourceType): string {
  return RESOURCE_LABELS[type];
}

const ACTION_LABELS: Record<AuditAction, string> = {
  READ: 'Read',
  CREATE: 'Create',
  UPDATE: 'Update',
};

export function auditActionLabel(action: AuditAction): string {
  return ACTION_LABELS[action];
}

const OUTCOME_LABELS: Record<AuditOutcome, string> = {
  ALLOWED: 'Allowed',
  DENIED: 'Denied',
  FAILED: 'Failed',
};

export function auditOutcomeLabel(outcome: AuditOutcome): string {
  return OUTCOME_LABELS[outcome];
}

// --- runtime checks of the backend's responses --------------------------------------------

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
const isString = (value: unknown): value is string => typeof value === 'string';
const optionalString = (value: unknown) => value === undefined || value === null || isString(value);
const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  (values as readonly unknown[]).includes(value);

export function isInvitation(value: unknown): value is Invitation {
  return (
    isObject(value) &&
    isString(value.id) &&
    isString(value.email) &&
    isString(value.fullName) &&
    oneOf(INVITATION_ROLES, value.role) &&
    oneOf(INVITATION_STATUSES, value.status) &&
    isString(value.createdAt) &&
    isString(value.expiresAt) &&
    optionalString(value.clinic) &&
    optionalString(value.specialty)
  );
}

export function isAdminUser(value: unknown): value is AdminUser {
  return (
    isObject(value) &&
    isString(value.id) &&
    isString(value.email) &&
    isString(value.fullName) &&
    optionalString(value.clinic) &&
    oneOf(ROLES, value.role) &&
    oneOf(ACCOUNT_STATUSES, value.status) &&
    isString(value.createdAt) &&
    optionalString(value.statusReason)
  );
}

export function isAuditEvent(value: unknown): value is AuditEvent {
  return (
    isObject(value) &&
    isString(value.id) &&
    isString(value.occurredAt) &&
    oneOf(AUDIT_ACTIONS, value.action) &&
    oneOf(AUDIT_RESOURCE_TYPES, value.resourceType) &&
    oneOf(AUDIT_OUTCOMES, value.outcome) &&
    optionalString(value.actorUserId) &&
    optionalString(value.resourceId)
  );
}

export function isPageOf<T>(
  value: unknown,
  isItem: (item: unknown) => item is T,
): value is Page<T> {
  return (
    isObject(value) &&
    Array.isArray(value.items) &&
    value.items.every(isItem) &&
    typeof value.page === 'number' &&
    typeof value.size === 'number' &&
    typeof value.total === 'number'
  );
}

const OVERVIEW_KEYS: (keyof AdminOverview)[] = [
  'activePatients',
  'verifiedDoctors',
  'unverifiedDoctors',
  'activeAdministrators',
  'deactivatedAccounts',
  'pendingInvitations',
  'assessmentsLast7Days',
  'unroutedReports',
  'deniedAccessesLast7Days',
];

export function isAdminOverview(value: unknown): value is AdminOverview {
  return isObject(value) && OVERVIEW_KEYS.every((key) => typeof value[key] === 'number');
}
