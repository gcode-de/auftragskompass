import { PostgreSqlContainer } from '@testcontainers/postgresql';

// CI-FLAKE-02: one PostgreSQL server for the whole browser run. Every
// container start adds a network interface to the runner, and Chromium on
// Linux then aborts its open requests - even to 127.0.0.1 - with
// net::ERR_NETWORK_CHANGED. Starting the server once, before any browser
// opens, removes those interface changes; each test still gets its own fresh
// database (see test-database.ts).
export default async function globalSetup() {
  const server = await new PostgreSqlContainer('postgres:17.6-alpine')
    .withCommand(['postgres', '-c', 'max_connections=400'])
    .start();
  process.env.AK_E2E_DATABASE_URL = server.getConnectionUri();
  return async () => {
    await server.stop();
  };
}
