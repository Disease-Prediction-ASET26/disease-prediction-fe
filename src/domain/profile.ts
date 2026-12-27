/** TypeScript mirror of the backend contract `openapi/profile-api.yaml` (MDD Iteration 6). */

export const ROLES = ['PATIENT', 'DOCTOR', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

/** MDD Iteration 12c: an administrator can deactivate any account; its data is kept. */
export const ACCOUNT_STATUSES = ['ACTIVE', 'DEACTIVATED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface Profile {
  id: string;
  /** From the Hanko session token, not typed by the user. */
  email: string;
  fullName: string;
  role: Role;
  /** ISO date (`YYYY-MM-DD`); patients only, optional. */
  dateOfBirth?: string | null;
  consentGranted: boolean;
  /** MDD Iteration 12c. A deactivated account can only read its own profile. */
  status?: AccountStatus;
  /** Doctors only: true once an administrator has verified the licence. */
  clinic?: string | null;
  doctorVerified?: boolean | null;
}

/**
 * MDD Iteration 12c: create the profile from an invitation (`POST /api/me/invitation`) instead
 * of the patient onboarding. The token comes from the invitation link.
 */
export interface AcceptInvitationRequest {
  token: string;
  /** Replaces the name the administrator entered. */
  fullName?: string;
  /** Required when the invitation is for a doctor. */
  licenseNumber?: string;
}

/** MDD Iteration 12c: what an invitation link is for, before signing in. */
export interface InvitationPreview {
  role: Role;
  /** The address the invitee must sign in with. */
  email: string;
  expiresAt: string;
}

export function isInvitationPreview(value: unknown): value is InvitationPreview {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.role === 'string' &&
    (ROLES as readonly string[]).includes(candidate.role) &&
    typeof candidate.email === 'string' &&
    typeof candidate.expiresAt === 'string'
  );
}

/** First-login onboarding. The backend refuses it without consent. */
export interface CreateProfileRequest {
  fullName: string;
  dateOfBirth?: string | null;
  consentGranted: boolean;
}

export function isProfile(value: unknown): value is Profile {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.email === 'string' &&
    typeof candidate.fullName === 'string' &&
    typeof candidate.role === 'string' &&
    (ROLES as readonly string[]).includes(candidate.role) &&
    typeof candidate.consentGranted === 'boolean' &&
    (candidate.dateOfBirth === undefined ||
      candidate.dateOfBirth === null ||
      typeof candidate.dateOfBirth === 'string') &&
    (candidate.status === undefined ||
      (ACCOUNT_STATUSES as readonly unknown[]).includes(candidate.status)) &&
    (candidate.clinic == null || typeof candidate.clinic === 'string') &&
    (candidate.doctorVerified === undefined ||
      candidate.doctorVerified === null ||
      typeof candidate.doctorVerified === 'boolean')
  );
}

/** A deactivated account: every page except the profile is refused by the backend. */
export function isDeactivated(profile: Profile | null | undefined): boolean {
  return profile?.status === 'DEACTIVATED';
}
