/**
 * The invitation token between opening the link and accepting it (MDD Iteration 12c). Kept in
 * `sessionStorage` only, so it survives the Hanko sign-in in the same tab but not the tab itself,
 * and it leaves the address bar as soon as the link is opened.
 */
const KEY = 'pocket-doc-invitation';

/** The shape of the backend's tokens: 32 random bytes, base64url without padding. */
const TOKEN = /^[A-Za-z0-9_-]{20,128}$/;

export function isInvitationToken(value: string | undefined | null): value is string {
  return typeof value === 'string' && TOKEN.test(value);
}

export function savePendingInvitation(token: string): void {
  try {
    window.sessionStorage.setItem(KEY, token);
  } catch {
    /* Storage may be unavailable; the user can open the link again. */
  }
}

export function readPendingInvitation(): string | null {
  try {
    const token = window.sessionStorage.getItem(KEY);
    return isInvitationToken(token) ? token : null;
  } catch {
    return null;
  }
}

export function clearPendingInvitation(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* Nothing to clear. */
  }
}
