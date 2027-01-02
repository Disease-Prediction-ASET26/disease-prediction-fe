import { pageTitle } from './pageTitle';
import { PATHS } from './paths';

describe('page titles', () => {
  it('names every configured route', () => {
    for (const path of Object.values(PATHS)) {
      expect(pageTitle(path.replace(/:[^/]+/g, 'example'))).not.toBe('Page not found');
    }
  });

  it('does not expose invitation tokens or report identifiers', () => {
    expect(pageTitle('/invite/secret-token')).toBe('Invitation');
    expect(pageTitle('/invite/accept')).toBe('Accept invitation');
    expect(pageTitle('/reports/private-id')).toBe('Assessment report');
    expect(pageTitle('/unknown')).toBe('Page not found');
  });
});
