function randomHex(length) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function generate() {
  let traceId;
  do {
    traceId = randomHex(16);
  } while (/^0{32}$/.test(traceId));

  let parentId;
  do {
    parentId = randomHex(8);
  } while (/^0{16}$/.test(parentId));

  return `${traceId}:${parentId}`;
}

export default { generate };
