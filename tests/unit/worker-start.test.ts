import { afterEach, describe, expect, test, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  startWorkerRuntime,
  workerRuntimeDependencies,
  type WorkerRuntimeDependencies,
} from '../../apps/worker/src/worker-start.js';
import { loadWebsiteOptionDrainActivation } from '../../packages/core/src/index.js';

const tenantId = '11111111-1111-4111-8111-111111111111',
  actorId = '22222222-2222-4222-8222-222222222222';

afterEach(() => {
  delete process.env.AK_GATEWAY_ORIGIN;
  delete process.env.AK_INQUIRY_TENANT_ID;
  delete process.env.AK_INQUIRY_OPERATOR_ID;
  delete process.env.AK_INQUIRY_DEFAULT_CONTACT_COUNTRY;
});

type Fixture = {
  calls: string[];
  logs: unknown[][];
  ready: boolean;
  expiryReady: boolean;
  drainReady: boolean;
  syncReady: boolean;
  reports: string[];
};

function fixture(overrides: Partial<Fixture> = {}) {
  const state: Fixture = {
    calls: [],
    logs: [],
    ready: true,
    expiryReady: true,
    drainReady: true,
    syncReady: true,
    reports: [],
    ...overrides,
  };
  const app = {
    log: {
      error: (...args: unknown[]) => {
        state.logs.push(args);
        state.calls.push('log:' + String(args.at(-1) ?? args[0]));
      },
      warn: (...args: unknown[]) =>
        state.calls.push('warn:' + String(args.at(-1) ?? args[0])),
    },
  } as unknown as FastifyInstance;
  const dependencies: WorkerRuntimeDependencies = {
    createServer: () => app,
    probe: async () => state.ready,
    startExpiry: (report) => {
      void report;
      state.calls.push('startExpiry');
      return {
        ready: () => state.expiryReady,
        stop: async () => {
          state.calls.push('stopExpiry');
        },
      };
    },
    loadOptionConfig: () => ({
      tenantId,
      actorId,
      newContactCountry: 'DE',
      intervalMs: 15000,
    }),
    optionDrainActive: loadWebsiteOptionDrainActivation,
    startDrain: (_pool, _dependencies, config, log, report) => {
      state.calls.push('startDrain:' + String(config.newContactCountry));
      void log;
      void report;
      return {
        ready: () => state.drainReady,
        stop: async () => {
          state.calls.push('stopDrain');
        },
        wake: () => {
          state.calls.push('wakeDrain');
        },
      };
    },
    loadSyncConfig: () => ({
      tenantId,
      actorId,
      origin: 'https://fictional.example.invalid',
      requestKey: { id: 'sync-a', secret: new Uint8Array(32) } as never,
      responseKeys: [],
      intervalMs: 30000,
    }),
    startSync: (_pool, _config, report) => {
      void report;
      state.calls.push('startSync');
      return {
        ready: () => state.syncReady,
        stop: async () => {
          state.calls.push('stopSync');
        },
      };
    },
  };
  return { state, dependencies };
}

describe('worker runtime wiring', () => {
  test('logs safe Telegram failure categories without the underlying error', async () => {
    const subject = fixture();
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      {
        connect: async () => {
          throw new Error('fictional secret connection detail');
        },
      } as never,
      subject.dependencies,
      {},
      () => '',
      async () => {},
      Buffer.alloc(32),
    );
    try {
      await vi.waitFor(() =>
        expect(subject.state.logs).toContainEqual([
          { telegramFailure: { type: 'database', stage: 'claim' } },
          'telegram_notification_failed',
        ]),
      );
      expect(JSON.stringify(subject.state.logs)).not.toContain(
        'fictional secret',
      );
    } finally {
      await runtime.close();
    }
  });

  test('reports a missing Telegram key only when notifications are configured', async () => {
    const configured = fixture();
    configured.dependencies.telegramConfigured = async () => true;
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      {} as never,
      configured.dependencies,
    );
    await vi.waitFor(() =>
      expect(configured.state.calls).toContain(
        'log:telegram_encryption_key_unavailable',
      ),
    );
    await runtime.close();

    const unused = fixture();
    unused.dependencies.telegramConfigured = async () => false;
    const unusedRuntime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      {} as never,
      unused.dependencies,
    );
    await Promise.resolve();
    expect(unused.state.calls).not.toContain(
      'log:telegram_encryption_key_unavailable',
    );
    await unusedRuntime.close();
  });

  test('registers health checks, starts the drain, and stops drain, sync and pool in that order', async () => {
    const subject = fixture(),
      checks: Record<string, () => Promise<boolean>> = {};
    subject.dependencies.createServer = (_config, probes) => {
      checks.database = probes.database;
      checks.worker = probes.worker;
      return {
        log: {
          error: (code: string) => subject.state.calls.push('log:' + code),
        },
      } as unknown as FastifyInstance;
    };
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      { query: () => 0 } as never,
      subject.dependencies,
      {
        AK_GATEWAY_ORIGIN: 'https://fictional.example.invalid',
        AK_INQUIRY_OPTION_DRAIN: 'on',
      },
      () => '',
      async () => {
        subject.state.calls.push('endPool');
      },
    );
    expect(await runtime.refreshSync()).toBe(true);
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'startDrain:DE',
      'startSync',
    ]);
    expect(await checks.database!()).toBe(true);
    expect(await checks.worker!()).toBe(true);
    subject.state.drainReady = false;
    expect(await checks.worker!()).toBe(false);
    subject.state.drainReady = true;
    subject.state.expiryReady = false;
    expect(await checks.worker!()).toBe(false);
    subject.state.expiryReady = true;
    expect(await runtime.refreshSync()).toBe(false);
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'startDrain:DE',
      'startSync',
    ]);
    expect(await checks.worker!()).toBe(true);
    subject.state.syncReady = false;
    expect(await checks.worker!()).toBe(false);
    await runtime.close();
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'startDrain:DE',
      'startSync',
      'stopDrain',
      'stopSync',
      'stopExpiry',
      'endPool',
    ]);
  });
  test('stays inert without a gateway origin and still drains local options', async () => {
    const subject = fixture({ syncReady: false });
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      { query: () => 0 } as never,
      subject.dependencies,
      {
        AK_GATEWAY_ORIGIN: 'https://fictional.example.invalid',
        AK_INQUIRY_OPTION_DRAIN: 'on',
      },
      () => '',
      async () => {
        subject.state.calls.push('endPool');
      },
    );
    expect(await runtime.refreshSync()).toBe(true);
    expect(await runtime.refreshSync()).toBe(false);
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'startDrain:DE',
      'startSync',
    ]);
    await runtime.close();
    expect(subject.state.calls.at(-1)).toBe('endPool');
  });
  test('an unconfigured option drain is skipped once and leaves the worker ready', async () => {
    const subject = fixture(),
      checks: Record<string, () => Promise<boolean>> = {};
    subject.dependencies.createServer = (_config, probes) => {
      checks.worker = probes.worker;
      return {
        log: {
          error: (code: string) => subject.state.calls.push('log:' + code),
          warn: (code: string) => subject.state.calls.push('warn:' + code),
        },
      } as unknown as FastifyInstance;
    };
    subject.dependencies.loadOptionConfig = vi.fn(() => null);
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      { query: () => 0 } as never,
      subject.dependencies,
      {},
      () => '',
      async () => {
        subject.state.calls.push('endPool');
      },
    );
    // No drain, no timer, one warning: entries simply stay visible exceptions.
    expect(runtime.drain).toBeNull();
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'warn:website_option_drain_unconfigured',
    ]);
    expect(await checks.worker!()).toBe(true);
    await runtime.close();
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'warn:website_option_drain_unconfigured',
      'stopExpiry',
      'endPool',
    ]);
  });
  test('a present but invalid option identity stays an error and keeps readiness down', async () => {
    const subject = fixture(),
      checks: Record<string, () => Promise<boolean>> = {};
    subject.dependencies.createServer = (_config, probes) => {
      checks.worker = probes.worker;
      return {
        log: {
          error: (code: string) => subject.state.calls.push('log:' + code),
          warn: (code: string) => subject.state.calls.push('warn:' + code),
        },
      } as unknown as FastifyInstance;
    };
    subject.dependencies.loadOptionConfig = vi.fn(() => {
      throw new Error('Invalid AK_INQUIRY_OPERATOR_ID');
    });
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      { query: () => 0 } as never,
      subject.dependencies,
      {},
      () => '',
      async () => {
        subject.state.calls.push('endPool');
      },
    );
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'log:website_option_config_invalid',
    ]);
    expect(await checks.worker!()).toBe(false);
    await runtime.close();
    expect(subject.state.calls.slice(-2)).toEqual(['stopExpiry', 'endPool']);
  });
  test('a broken sync configuration cannot crash startup and keeps the worker healthy', async () => {
    const subject = fixture(),
      checks: Record<string, () => Promise<boolean>> = {};
    subject.dependencies.createServer = (_config, probes) => {
      checks.worker = probes.worker;
      return {
        log: {
          error: (code: string) => subject.state.calls.push('log:' + code),
          warn: (code: string) => subject.state.calls.push('warn:' + code),
        },
      } as unknown as FastifyInstance;
    };
    subject.dependencies.loadSyncConfig = vi.fn(() => {
      throw new Error('Missing configuration: AK_INQUIRY_SYNC_KEYS_FILE');
    });
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      { query: () => 0 } as never,
      subject.dependencies,
      {
        AK_GATEWAY_ORIGIN: 'https://fictional.example.invalid',
        AK_INQUIRY_OPTION_DRAIN: 'on',
      },
      () => '',
      async () => {
        subject.state.calls.push('endPool');
      },
    );
    await expect(runtime.refreshSync()).resolves.toBe(false);
    expect(subject.state.calls).toContain('log:inquiry_sync_config_invalid');
    expect(subject.state.calls.filter((c) => c === 'startSync')).toEqual([]);
    expect(await checks.worker!()).toBe(true);
    await runtime.close();
  });
  // BKP004.1: an automatic image update replaces the binary, so configured
  // identities alone must no longer convert a real backlog on their own.
  test('configured identities without the explicit activation start no timer, warn once and stay ready', async () => {
    for (const env of [{}, { AK_INQUIRY_OPTION_DRAIN: 'off' }]) {
      const subject = fixture(),
        checks: Record<string, () => Promise<boolean>> = {};
      subject.dependencies.createServer = (_config, probes) => {
        checks.worker = probes.worker;
        return {
          log: {
            error: (code: string) => subject.state.calls.push('log:' + code),
            warn: (code: string) => subject.state.calls.push('warn:' + code),
          },
        } as unknown as FastifyInstance;
      };
      const runtime = await startWorkerRuntime(
        { logLevel: 'silent' } as never,
        { query: () => 0 } as never,
        subject.dependencies,
        env,
        () => '',
        async () => {
          subject.state.calls.push('endPool');
        },
      );
      // Staging, acknowledgement and manual takeover are untouched: only the
      // timer is absent, and a paused drain must not pull readiness down.
      expect(runtime.drain).toBeNull();
      expect(subject.state.calls).toEqual([
        'startExpiry',
        'warn:website_option_drain_inactive',
      ]);
      expect(await checks.worker!()).toBe(true);
      await runtime.close();
      expect(subject.state.calls).toEqual([
        'startExpiry',
        'warn:website_option_drain_inactive',
        'stopExpiry',
        'endPool',
      ]);
    }
  });
  test('an explicitly activated drain starts as before and logs no pause', async () => {
    const subject = fixture();
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      { query: () => 0 } as never,
      subject.dependencies,
      { AK_INQUIRY_OPTION_DRAIN: 'on' },
      () => '',
      async () => {
        subject.state.calls.push('endPool');
      },
    );
    expect(subject.state.calls).toEqual(['startExpiry', 'startDrain:DE']);
    await runtime.close();
    expect(subject.state.calls).toEqual([
      'startExpiry',
      'startDrain:DE',
      'stopDrain',
      'stopExpiry',
      'endPool',
    ]);
  });
  test('successful sync pulls wake only an activated option drain', async () => {
    for (const [activation, shouldWake] of [
      ['on', true],
      ['off', false],
    ] as const) {
      const subject = fixture();
      subject.dependencies.startSync = (_pool, _config, _report, onPull) => {
        subject.state.calls.push('startSync');
        onPull?.();
        return {
          ready: () => true,
          stop: async () => {
            subject.state.calls.push('stopSync');
          },
        };
      };
      const runtime = await startWorkerRuntime(
        { logLevel: 'silent' } as never,
        { query: () => 0 } as never,
        subject.dependencies,
        {
          AK_GATEWAY_ORIGIN: 'https://fictional.example.invalid',
          AK_INQUIRY_OPTION_DRAIN: activation,
        },
        () => '',
      );
      expect(await runtime.refreshSync()).toBe(true);
      expect(subject.state.calls.includes('wakeDrain')).toBe(shouldWake);
      await runtime.close();
    }
  });
  test('a malformed activation value is a configuration error instead of a pause', async () => {
    for (const value of ['1', 'true', 'ON', '']) {
      const subject = fixture(),
        checks: Record<string, () => Promise<boolean>> = {};
      subject.dependencies.createServer = (_config, probes) => {
        checks.worker = probes.worker;
        return {
          log: {
            error: (code: string) => subject.state.calls.push('log:' + code),
            warn: (code: string) => subject.state.calls.push('warn:' + code),
          },
        } as unknown as FastifyInstance;
      };
      const runtime = await startWorkerRuntime(
        { logLevel: 'silent' } as never,
        { query: () => 0 } as never,
        subject.dependencies,
        { AK_INQUIRY_OPTION_DRAIN: value },
        () => '',
        async () => {
          subject.state.calls.push('endPool');
        },
      );
      // Half or malformed is a bug nobody would notice otherwise, exactly like a
      // half-configured identity: fixed error, readiness down, no timer.
      expect(subject.state.calls).toEqual([
        'startExpiry',
        'log:website_option_config_invalid',
      ]);
      expect(await checks.worker!()).toBe(false);
      await runtime.close();
    }
  });

  test('runs the daily task summary with the admin origin and stops it on close', async () => {
    const subject = fixture();
    let report: (() => void) | undefined;
    subject.dependencies.startDigest = (_pool, onFailure, origin) => {
      report = onFailure;
      subject.state.calls.push('startDigest:' + origin);
      return {
        ready: () => true,
        stop: async () => {
          subject.state.calls.push('stopDigest');
        },
      };
    };
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent' } as never,
      {} as never,
      subject.dependencies,
      { AK_AUTH_ORIGIN: 'https://admin.example.invalid' },
    );
    report!();
    await runtime.close();
    expect(subject.state.calls).toContain(
      'startDigest:https://admin.example.invalid',
    );
    expect(subject.state.calls).toContain('log:task_digest_failed');
    expect(subject.state.calls).toContain('stopDigest');
  });

  test('copies into the NAS order folders only with a root, outside readiness', async () => {
    const subject = fixture();
    let report: ((reason: string) => void) | undefined;
    subject.dependencies.startOrderFolders = (
      _pool,
      onFailure,
      root,
      _store,
      photoStore,
    ) => {
      report = onFailure;
      subject.state.calls.push(
        'startOrderFolders:' + root + (photoStore ? '+photos' : ''),
      );
      return {
        ready: () => false,
        stop: async () => {
          subject.state.calls.push('stopOrderFolders');
        },
      };
    };
    const without = await startWorkerRuntime(
      { logLevel: 'silent', documentStorage: '/fictional/store' } as never,
      {} as never,
      subject.dependencies,
      {},
    );
    await without.close();
    expect(subject.state.calls.join()).not.toContain('startOrderFolders');
    const runtime = await startWorkerRuntime(
      { logLevel: 'silent', documentStorage: '/fictional/store' } as never,
      {} as never,
      subject.dependencies,
      { AK_ORDER_FOLDER_ROOT: '/fictional/orders' },
    );
    report!('order_folder_root_unavailable');
    await runtime.close();
    expect(subject.state.calls).toContain(
      'startOrderFolders:/fictional/orders',
    );
    // PORTAL-04a: the photo store comes along only when configured.
    const photos = await startWorkerRuntime(
      { logLevel: 'silent', documentStorage: '/fictional/store' } as never,
      {} as never,
      subject.dependencies,
      {
        AK_ORDER_FOLDER_ROOT: '/fictional/orders',
        AK_PORTAL_PHOTO_STORAGE: '/fictional/photos',
      },
    );
    await photos.close();
    expect(subject.state.calls).toContain(
      'startOrderFolders:/fictional/orders+photos',
    );
    expect(subject.state.calls).toContain('warn:order_folder_root_unavailable');
    expect(subject.state.calls).toContain('stopOrderFolders');
  });

  test('the default order folder loop reports a missing root', async () => {
    const report = vi.fn();
    const loop = workerRuntimeDependencies.startOrderFolders!(
      {} as never,
      report,
      '/fictional/missing-root',
      {
        put: async () => {},
        read: async () => Buffer.alloc(0),
        remove: async () => {},
      },
    );
    await vi.waitFor(() =>
      expect(report).toHaveBeenCalledWith('order_folder_root_unavailable'),
    );
    await loop.stop();
  });

  test('the default task summary loop reports a database failure', async () => {
    const report = vi.fn();
    const loop = workerRuntimeDependencies.startDigest!(
      {
        connect: async () => {
          throw new Error('fictional connection detail');
        },
        query: async () => {
          throw new Error('fictional connection detail');
        },
      } as never,
      report,
      '',
    );
    await vi.waitFor(() => expect(report).toHaveBeenCalled());
    await loop.stop();
  });
});
