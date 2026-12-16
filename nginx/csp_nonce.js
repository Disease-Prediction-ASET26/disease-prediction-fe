function generate() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomHex(length) {
  while (true) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (!/^0+$/.test(value)) return value;
  }
}

function shouldSample(randomValue) {
  return randomValue / 0x100000000 < 0.1;
}

function generateTraceparent() {
  const traceId = randomHex(16);
  const parentId = randomHex(8);
  const sample = shouldSample(crypto.getRandomValues(new Uint32Array(1))[0]);
  return `00-${traceId}-${parentId}-${sample ? '01' : '00'}`;
}

export default { generate, generateTraceparent, shouldSample };
