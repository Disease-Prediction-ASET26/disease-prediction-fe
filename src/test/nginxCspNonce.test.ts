// @ts-expect-error Nginx loads this JavaScript module directly and does not need TypeScript declarations.
import cspNonce from '../../nginx/csp_nonce.js';

describe('Nginx CSP nonce', () => {
  it('generates a 128-bit hexadecimal nonce', () => {
    expect(cspNonce.generate()).toMatch(/^[0-9a-f]{32}$/);
  });
});
