// The session secret stays in memory. A fresh nonce is used for each write.
type PendingPayment = {
  documentId: string;
  requestId: string;
  date: string;
  amount: string;
  method: 'bank_transfer' | 'cash' | 'card' | 'other';
  note: string;
};
const encoder = new TextEncoder();
const encode = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const decode = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
async function digest(value: string) {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', encoder.encode(value)),
  );
}
async function sessionKeys(session: string) {
  if (!session) throw new Error('session');
  const [keyBytes, identity] = await Promise.all([
    digest('payment-key:' + session),
    digest('payment-session:' + session),
  ]);
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  return { key, identity: encode(identity) };
}
export async function writePendingPayment(
  storageKey: string,
  session: string,
  payment: PendingPayment,
) {
  const { key, identity } = await sessionKeys(session);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: encoder.encode(storageKey) },
    key,
    encoder.encode(JSON.stringify(payment)),
  );
  sessionStorage.setItem(
    storageKey,
    JSON.stringify({
      identity,
      nonce: encode(nonce),
      ciphertext: encode(new Uint8Array(ciphertext)),
    }),
  );
}
export async function readPendingPayment(
  storageKey: string,
  session: string,
): Promise<PendingPayment | null> {
  const stored = sessionStorage.getItem(storageKey);
  if (!stored) return null;
  const envelope = JSON.parse(stored) as {
    identity: string;
    nonce: string;
    ciphertext: string;
  };
  const { key, identity } = await sessionKeys(session);
  if (envelope.identity !== identity) {
    sessionStorage.removeItem(storageKey);
    return null;
  }
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: decode(envelope.nonce),
      additionalData: encoder.encode(storageKey),
    },
    key,
    decode(envelope.ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as PendingPayment;
}
