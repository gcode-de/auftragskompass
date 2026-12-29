// PORTAL-09: the separate agreement that the business starts at once. The
// operator writes its text or picks a PDF from the file library. Every saved
// version stays as it was, addressed by the hash of its text and file.
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { database, type Connection } from './database.js';

/** A sealed file has to fit into one signed message to the gateway. */
export const agreementFileLimit = 5 * 1024 * 1024;

export type PortalAgreementInput = {
  title: string;
  body: string;
  fileId: string | null;
};
export type PortalAgreement = {
  hash: string;
  title: string;
  body: string;
  file: { id: string; name: string; sha256: string } | null;
};
export class PortalAgreementError extends Error {}

type ReviewedSql = {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }>;
};
const run = (connection: Connection, statement: ReturnType<typeof sql>) =>
  (database(connection) as unknown as ReviewedSql).execute(statement);

/** Stores this version unless it exists and returns its hash. */
export async function storePortalAgreement(
  connection: Connection,
  tenantId: string,
  input: PortalAgreementInput,
  at: Date,
): Promise<string> {
  const title = input.title.trim(),
    body = input.body.trim();
  if (!title || (!body && !input.fileId))
    throw new PortalAgreementError('agreement_empty');
  type File = {
    display_name: string;
    sha256: string;
    storage_key: string;
    size_bytes: string;
  };
  let file: File | null = null;
  if (input.fileId) {
    const { rows } = await run(
      connection,
      sql`SELECT display_name, sha256, storage_key, size_bytes FROM library_files
           WHERE tenant_id = ${tenantId} AND id = ${input.fileId}
             AND scoped_event_id IS NULL AND media_type = 'application/pdf'
             AND state = 'available' AND scan_state = 'not_scanned'`,
    );
    file = (rows[0] as File | undefined) ?? null;
    if (!file) throw new PortalAgreementError('agreement_file_missing');
    if (Number(file.size_bytes) > agreementFileLimit)
      throw new PortalAgreementError('agreement_file_too_large');
  }
  const hash = createHash('sha256')
    .update(
      JSON.stringify([
        title,
        body,
        input.fileId,
        file?.display_name ?? null,
        file?.sha256 ?? null,
      ]),
    )
    .digest('hex');
  await run(
    connection,
    sql`INSERT INTO portal_agreements
          (tenant_id, hash, title, body, library_file_id, file_name, file_sha256,
           file_key, file_bytes, created_at)
        VALUES (${tenantId}, ${hash}, ${title}, ${body}, ${input.fileId},
                ${file?.display_name ?? null}, ${file?.sha256 ?? null},
                ${file?.storage_key ?? null}, ${file ? Number(file.size_bytes) : null}, ${at})
        ON CONFLICT DO NOTHING`,
  );
  return hash;
}

type Row = {
  hash: string;
  title: string;
  body: string;
  library_file_id: string | null;
  file_name: string | null;
  file_sha256: string | null;
  file_key: string | null;
  file_bytes: string | null;
};
async function agreementRow(
  connection: Connection,
  tenantId: string,
  hash: string,
): Promise<Row | null> {
  const { rows } = await run(
    connection,
    sql`SELECT hash, title, body, library_file_id, file_name, file_sha256, file_key, file_bytes
          FROM portal_agreements WHERE tenant_id = ${tenantId} AND hash = ${hash}`,
  );
  return (rows[0] as Row) ?? null;
}

export async function portalAgreement(
  connection: Connection,
  tenantId: string,
  hash: string | null,
): Promise<PortalAgreement | null> {
  const row = hash ? await agreementRow(connection, tenantId, hash) : null;
  return (
    row && {
      hash: row.hash,
      title: row.title,
      body: row.body,
      file:
        row.library_file_id && row.file_name && row.file_sha256
          ? {
              id: row.library_file_id,
              name: row.file_name,
              sha256: row.file_sha256,
            }
          : null,
    }
  );
}

/** Where the agreement's PDF lies: for the gateway copy and the proof mail. */
export async function portalAgreementFile(
  connection: Connection,
  tenantId: string,
  hash: string,
): Promise<{
  id: string;
  name: string;
  sha256: string;
  key: string;
  bytes: number;
} | null> {
  const row = await agreementRow(connection, tenantId, hash);
  return row?.library_file_id
    ? {
        id: row.library_file_id,
        name: row.file_name!,
        sha256: row.file_sha256!,
        key: row.file_key!,
        bytes: Number(row.file_bytes),
      }
    : null;
}
