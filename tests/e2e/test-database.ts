import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

/** A fresh, empty database on the shared e2e server (CI-FLAKE-02). It keeps
 * the two calls the tests used on their own container, so isolation between
 * tests stays the same: nothing is shared but the server process. */
export type TestDatabase = {
  getConnectionUri(): string;
  stop(): Promise<void>;
};

async function admin<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const server = process.env.AK_E2E_DATABASE_URL;
  if (!server)
    throw new Error('AK_E2E_DATABASE_URL is missing; run through playwright');
  const client = new Client({ connectionString: server });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

export async function testDatabase(): Promise<TestDatabase> {
  const name = 'e2e_' + randomUUID().replaceAll('-', '');
  await admin((client) => client.query(`CREATE DATABASE "${name}"`));
  const uri = new URL(process.env.AK_E2E_DATABASE_URL!);
  uri.pathname = '/' + name;
  return {
    getConnectionUri: () => uri.toString(),
    stop: async () => {
      await admin((client) =>
        client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
      );
    },
  };
}
