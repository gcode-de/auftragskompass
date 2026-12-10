import type { GatewayKey, signGatewayMessage } from './gateway-message.js';
import { WebsiteInquiryError } from './website-inquiries.js';
export type InquirySyncOptions = {
  origin: string;
  requestKey: GatewayKey;
  responseKeys: readonly GatewayKey[];
  now?: () => Date;
  /** INQUIRY-INFO-01: the admin address for notification links. */
  noticeOrigin?: string;
};
export function inquirySyncOptions(options: InquirySyncOptions) {
  try {
    const origin = new URL(options.origin);
    if (
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash ||
      !options.responseKeys.length
    )
      throw new Error();
    return {
      origin: origin.origin,
      requestKey: {
        ...options.requestKey,
        secret: Buffer.from(options.requestKey.secret),
      },
      keys: options.responseKeys.map((key) => ({
        ...key,
        secret: Buffer.from(key.secret),
      })),
      now: options.now ?? (() => new Date()),
      noticeOrigin: options.noticeOrigin ?? '',
    };
  } catch {
    throw new WebsiteInquiryError('invalid');
  }
}
export async function postInquiryGatewayPacket(
  origin: string,
  kind: 'pull' | 'ack' | 'publish' | 'portal-publish' | 'portal-file',
  packet: ReturnType<typeof signGatewayMessage>,
) {
  const path =
    kind === 'publish'
      ? '/sync/v1/forms/publish'
      : kind === 'portal-publish'
        ? '/sync/v1/portal/publish'
        : kind === 'portal-file'
          ? '/sync/v1/portal/file'
          : '/sync/v1/inquiries/' + kind;
  const response = await fetch(origin + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(packet),
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(kind === 'portal-file' ? 60_000 : 10_000),
  });
  if (
    response.status !== 200 ||
    response.headers
      .get('content-type')
      ?.split(';')[0]!
      .trim()
      .toLowerCase() !== 'application/json' ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error();
  }
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    if (Number(response.headers.get('content-length')) > 132096)
      throw new Error();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 132096) throw new Error();
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
  );
}
