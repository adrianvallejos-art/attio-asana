// Reads the exact raw bytes of a request body. Needed whenever a caller
// signs the request (Attio, Asana): the HMAC is computed over those exact
// bytes, so parsing the body first (even to re-serialize it identically)
// risks a mismatch — read raw, verify, THEN JSON.parse the same string.
export function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
