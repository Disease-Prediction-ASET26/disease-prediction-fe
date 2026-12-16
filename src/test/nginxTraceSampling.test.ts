// @ts-expect-error Nginx loads this JavaScript module directly and does not need TypeScript declarations.
import cspNonce from '../../nginx/csp_nonce.js';

describe('Nginx trace context', () => {
  it('marks every generated API request as sampled', () => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      expect(cspNonce.generateTraceparent()).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    }
  });
});
