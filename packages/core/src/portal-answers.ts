// PORTAL-10: the customer's answers from the portal, fetched with the files.
// Each is opened with the token of the link it came through and stored (or
// dropped when unreadable) before the gateway deletes it.
import type { Pool } from 'pg';
import { openPortalData } from './portal-crypto.js';
import { receiveWithdrawal } from './portal-withdrawal.js';
import { receiveLayoutDecision } from './print-layout-drafts.js';
import { receivePhotoVisibility } from './photo-deliveries.js';

export const portalAnswerKinds = ['withdrawal', 'layout', 'photos'] as const;
export type PortalAnswerKind = (typeof portalAnswerKinds)[number];

export async function receivePortalAnswer(
  pool: Pool,
  tenantId: string,
  entry: {
    answerId: string;
    linkId: string;
    kind: PortalAnswerKind;
    receivedAt: string;
    data: { iv: Buffer; tag: Buffer; data: Buffer };
  },
): Promise<void> {
  const { rows } = await pool.query<{ token: string; event_id: string }>(
    `SELECT token, event_id FROM portal_links
      WHERE tenant_id = $1 AND id = $2 AND scope = 'portal'`,
    [tenantId, entry.linkId],
  );
  const link = rows[0];
  const plain = link && openPortalData(link.token, entry.linkId, entry.data);
  if (!link || !plain) return;
  let input: unknown;
  try {
    input = JSON.parse(plain.toString('utf8'));
  } catch {
    return;
  }
  const source = {
    id: entry.answerId,
    linkId: entry.linkId,
    eventId: link.event_id,
    receivedAt: new Date(entry.receivedAt),
  };
  if (entry.kind === 'withdrawal')
    await receiveWithdrawal(pool, tenantId, source, input);
  else if (entry.kind === 'layout')
    await receiveLayoutDecision(pool, tenantId, source, input);
  else await receivePhotoVisibility(pool, tenantId, link.event_id, input);
}
export type PortalAnswerSource = {
  id: string;
  linkId: string;
  eventId: string;
  receivedAt: Date;
};
