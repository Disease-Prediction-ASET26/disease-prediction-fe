// @ts-expect-error Nginx loads this JavaScript module directly and does not need TypeScript declarations.
import cspNonce from '../../nginx/csp_nonce.js';

describe('Nginx trace sampling threshold', () => {
  it('sets the sampled flag below the 10% uint32 cutoff only', () => {
    expect(cspNonce.shouldSample(0)).toBe(true);
    expect(cspNonce.shouldSample(0x19999999)).toBe(true);
    expect(cspNonce.shouldSample(0x1999999a)).toBe(false);
    expect(cspNonce.shouldSample(0xffffffff)).toBe(false);
  });
});
