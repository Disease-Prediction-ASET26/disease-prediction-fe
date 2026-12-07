import {
  clearPendingInvitation,
  isInvitationToken,
  readPendingInvitation,
  savePendingInvitation,
} from './pendingInvitation';

const TOKEN = 'dGhpcy1pcy1hLXRlc3QtdG9rZW4tb2YtNDMtY2hhcnM';

describe('pending invitation (MDD Iteration 12c)', () => {
  afterEach(() => window.sessionStorage.clear());

  it('accepts only the shape of the backend tokens', () => {
    expect(isInvitationToken(TOKEN)).toBe(true);
    expect(isInvitationToken('short')).toBe(false);
    expect(isInvitationToken('has spaces in it and is long enough')).toBe(false);
    expect(isInvitationToken('<script>alert(1)</script>xxxxxxxxxx')).toBe(false);
    expect(isInvitationToken(undefined)).toBe(false);
  });

  it('keeps the token for this tab until it is cleared', () => {
    savePendingInvitation(TOKEN);
    expect(readPendingInvitation()).toBe(TOKEN);
    clearPendingInvitation();
    expect(readPendingInvitation()).toBeNull();
  });

  it('ignores a stored value that is not a token', () => {
    window.sessionStorage.setItem('pocket-doc-invitation', 'javascript:alert(1)');
    expect(readPendingInvitation()).toBeNull();
  });
});
