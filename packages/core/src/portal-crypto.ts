import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

// PORTAL-01: the customer link carries the only key to its content. The core
// keeps the token (the administration must show the link again); the public
// gateway keeps its hash and ciphertext sealed with a key derived from it, so
// a copy of the gateway database reveals neither the link nor the content.
export const portalTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export type SealedPortalData = { iv: string; tag: string; data: string };

export function newPortalToken(): string {
  return randomBytes(32).toString('base64url');
}

export function portalTokenHash(token: string): string {
  return createHash('sha256')
    .update('ak-portal-token\n' + token)
    .digest('hex');
}

function key(token: string, linkId: string): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(token, 'utf8'),
      Buffer.from(linkId, 'utf8'),
      'ak-portal-v1',
      32,
    ),
  );
}

export function sealPortalData(
  token: string,
  linkId: string,
  bytes: Buffer,
): SealedPortalData {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(token, linkId), iv);
  const data = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

/** `null` for a wrong token or tampered data; never throws on bad input. */
export function openPortalData(
  token: string,
  linkId: string,
  sealed: { iv: Buffer; tag: Buffer; data: Buffer },
): Buffer | null {
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key(token, linkId),
      sealed.iv,
    );
    decipher.setAuthTag(sealed.tag);
    return Buffer.concat([decipher.update(sealed.data), decipher.final()]);
  } catch {
    return null;
  }
}
