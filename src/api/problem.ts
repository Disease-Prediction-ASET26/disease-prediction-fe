import { ApiProblemError } from './errors';

/**
 * Patient-facing messages for the backend's problem codes (`application/problem+json`, field
 * `code`). Unknown codes fall back to a generic message; the backend's own text is not shown.
 */
const MESSAGES: Record<string, string> = {
  'slot-unavailable': 'That time is no longer available. Choose another time.',
  'patient-time-conflict': 'You already have a visit at this time.',
  'appointment-started': 'This visit has already started.',
  'visit-not-found': 'This visit is no longer available.',
  'invalid-slot': 'Choose a future time on the hour or half hour.',
  'invalid-slots':
    'Some of these times have passed or are no longer valid. Check the preview and publish again.',
  'profile-required': 'Complete your profile before starting an assessment.',
  'consent-required':
    'Consent to processing your health data is required. You can give it on your account page.',
  forbidden: 'This feature is only available to patient accounts.',
  'profile-exists': 'Your profile already exists.',
  'email-not-verified': 'Your account has no verified email address. Sign in again with email.',
  'account-quarantined': 'Your account needs review. Please contact support.',
  'invalid-profile': 'Please check the details you entered.',
  'identity-unavailable': 'Sign-in could not be confirmed right now. Please try again shortly.',
  unauthorized: 'Your session has ended. Please sign in again.',
  // MDD Iteration 12c: deactivated accounts, invitations and the admin console.
  'account-deactivated': 'Your account has been deactivated. Contact an administrator.',
  'invitation-invalid':
    'This invitation link is not valid any more. Ask an administrator for a new one.',
  'invitation-email-mismatch': 'Sign in with the email address the invitation was sent to.',
  'invitation-pending':
    'You have been invited as a doctor or an administrator. Open the link in your invitation email to accept it.',
  'license-number-taken': 'Another doctor account already uses this licence number.',
  'account-exists': 'An account already exists for this email address.',
  'invitation-exists': 'This email address already has a pending invitation. Resend it instead.',
  'invalid-invitation': 'Please check the invitation details.',
  'invitation-not-found': 'This invitation no longer exists. Reload the page.',
  'invitation-not-pending': 'This invitation was already accepted or revoked. Reload the page.',
  'user-not-found': 'This account no longer exists. Reload the page.',
  'self-deactivation': 'You cannot deactivate your own account. Ask another administrator.',
  'last-admin': 'The last active administrator cannot be deactivated.',
  'account-status-unchanged': 'The account already has this status. Reload the page.',
  'invalid-deactivation': 'Enter a reason of up to 500 characters.',
  'not-a-doctor': 'This account is not a doctor.',
  'doctor-not-verified': 'Your doctor account is waiting for verification by an administrator.',
  'invalid-review': 'Enter clinical notes before saving the review.',
  'report-not-shareable': 'This assessment cannot be sent to a specialist.',
  'specialist-unavailable': 'No matching specialist is available. You can try again later.',
};

const FALLBACK = 'Something went wrong. Please try again.';

/** Reads the `code` of a problem response, or `null` if the body is not a problem. */
export async function readProblemCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (typeof body === 'object' && body !== null && 'code' in body) {
      const code = (body as { code: unknown }).code;
      return typeof code === 'string' ? code : null;
    }
  } catch {
    // Not JSON.
  }
  return null;
}

export async function toProblemError(response: Response): Promise<ApiProblemError> {
  const code = (await readProblemCode(response)) ?? 'unknown';
  return new ApiProblemError(code, response.status, MESSAGES[code] ?? FALLBACK);
}
