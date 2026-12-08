/*!
 * Kote queue contract tests · Design & developed by mydesignnexus — https://www.mydesignnexus.in/
 */
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { describe, expect, it, vi } from "vitest";

const testState = vi.hoisted(() => ({
  getDb: vi.fn(),
  execute: vi.fn(),
  query: vi.fn(),
}));

vi.mock("../db", () => ({ getDb: testState.getDb }));
vi.mock("./db", () => ({ execute: testState.execute, query: testState.query }));

import { startQueue } from "./queue";

const dialect = new MySqlDialect();
const sqlText = (statement: unknown): string =>
  dialect
    .sqlToQuery(statement as Parameters<typeof dialect.sqlToQuery>[0])
    .sql.replace(/\s+/g, " ")
    .trim();

type Deferred = { promise: Promise<void>; resolve: () => void };
function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>(value => {
    resolve = value;
  });
  return { promise, resolve };
}

async function eventually(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50 && !check(); attempt += 1)
    await new Promise(resolve => setTimeout(resolve, 0));
}

describe("durable queue claim contract", () => {
  it("renders MySQL LIMIT before FOR UPDATE SKIP LOCKED and locks the mutex before commit", async () => {
    const statements: string[] = [];
    let committed = false;
    const job = {
      id: 1,
      workspace_id: 11,
      job_key: "job:1",
      kind: "monitor",
      payload: "{}",
      status: "queued",
      attempts: 0,
      max_attempts: 3,
      run_after: new Date(),
      locked_by: null,
      lease_until: null,
    };
    const db = {
      transaction: vi.fn(
        async (
          callback: (tx: {
            execute: (statement: unknown) => Promise<unknown>;
          }) => Promise<unknown>
        ) => {
          const tx = {
            execute: vi.fn(async (statement: unknown) => {
              const text = sqlText(statement);
              statements.push(text);
              if (text.includes("GET_LOCK")) return [[{ acquired: 1 }]];
              if (text.includes("INSERT INTO kote_queue_mutex")) return [];
              if (text.includes("SELECT id FROM kote_queue_mutex"))
                return [[{ id: 1 }]];
              if (text.includes("UPDATE kote_jobs SET status='queued'"))
                return [];
              if (text.includes("SELECT COUNT(*) AS count FROM kote_jobs"))
                return [[{ count: 0 }]];
              if (text.includes("SELECT j.* FROM kote_jobs")) return [[job]];
              if (text.includes("UPDATE kote_jobs SET status='running'"))
                return [];
              if (text.includes("SELECT * FROM kote_jobs WHERE id="))
                return [
                  [
                    {
                      ...job,
                      status: "running",
                      attempts: 1,
                      locked_by: "worker-contract",
                    },
                  ],
                ];
              if (text.includes("RELEASE_LOCK")) return [[{ released: 1 }]];
              throw new Error(`unexpected mock SQL: ${text}`);
            }),
          };
          const result = await callback(tx);
          committed = true;
          return result;
        }
      ),
    };
    testState.getDb.mockResolvedValue(db);
    testState.execute.mockResolvedValue(undefined);
    testState.query.mockResolvedValue([{ id: 1 }]);

    const gate = deferred();
    const queue = startQueue(async () => gate.promise, {
      workerId: "worker-contract",
      pollMs: 100_000,
    });
    await eventually(() =>
      statements.some(statement =>
        statement.includes("SELECT j.* FROM kote_jobs")
      )
    );
    queue.stop();
    gate.resolve();
    await eventually(() => committed);

    const candidateSql = statements.find(statement =>
      statement.includes("SELECT j.* FROM kote_jobs")
    );
    expect(candidateSql).toMatch(
      /ORDER BY j\.id LIMIT 20 FOR UPDATE SKIP LOCKED/
    );
    expect(candidateSql).not.toMatch(/FOR UPDATE SKIP LOCKED LIMIT/);
    expect(
      statements.findIndex(statement =>
        statement.includes("INSERT INTO kote_queue_mutex")
      )
    ).toBeLessThan(
      statements.findIndex(statement =>
        statement.includes("SELECT id FROM kote_queue_mutex")
      )
    );
    expect(
      statements.findIndex(statement => statement.includes("RELEASE_LOCK"))
    ).toBeLessThan(statements.length);
    expect(committed).toBe(true);
  });

  it("uses the database running count so separate workers cannot exceed two jobs globally", async () => {
    let running = 0;
    let nextJob = 0;
    let mutexChain = Promise.resolve();
    const jobs = [1, 2, 3].map(id => ({
      id,
      workspace_id: id,
      job_key: `job:${id}`,
      kind: "monitor",
      payload: "{}",
      status: "queued",
      attempts: 0,
      max_attempts: 3,
      run_after: new Date(),
      locked_by: null,
      lease_until: null,
    }));
    const handlers: Deferred[] = [];
    const claimedWorkers = new Set<string>();
    const db = {
      transaction: vi.fn(
        async (
          callback: (tx: {
            execute: (statement: unknown) => Promise<unknown>;
          }) => Promise<unknown>
        ) => {
          const previous = mutexChain;
          let release!: () => void;
          mutexChain = new Promise<void>(resolve => {
            release = resolve;
          });
          await previous;
          let claimed = jobs[nextJob];
          let claimedWorker = "";
          const tx = {
            execute: vi.fn(async (statement: unknown) => {
              const text = sqlText(statement);
              if (text.includes("GET_LOCK")) return [[{ acquired: 1 }]];
              if (text.includes("INSERT INTO kote_queue_mutex")) return [];
              if (text.includes("SELECT id FROM kote_queue_mutex"))
                return [[{ id: 1 }]];
              if (text.includes("UPDATE kote_jobs SET status='queued'"))
                return [];
              if (text.includes("SELECT COUNT(*) AS count FROM kote_jobs"))
                return [[{ count: running }]];
              if (text.includes("SELECT j.* FROM kote_jobs")) {
                if (running >= 2 || !claimed) return [];
                return [[claimed]];
              }
              if (text.includes("UPDATE kote_jobs SET status='running'")) {
                running += 1;
                nextJob += 1;
                claimedWorker = `worker-${claimed.id}`;
                claimedWorkers.add(claimedWorker);
                return [];
              }
              if (text.includes("SELECT * FROM kote_jobs WHERE id="))
                return [
                  [
                    {
                      ...claimed,
                      status: "running",
                      attempts: 1,
                      locked_by: claimedWorker,
                    },
                  ],
                ];
              if (text.includes("RELEASE_LOCK")) return [[{ released: 1 }]];
              throw new Error(`unexpected mock SQL: ${text}`);
            }),
          };
          try {
            return await callback(tx);
          } finally {
            release();
          }
        }
      ),
    };
    testState.getDb.mockResolvedValue(db);
    testState.execute.mockResolvedValue(undefined);
    testState.query.mockImplementation(async statement => {
      const text = sqlText(statement);
      if (text.includes("kote_job_runs")) return [{ id: 1 }];
      if (text.includes("SELECT status FROM kote_jobs"))
        return [{ status: "running" }];
      if (text.includes("locked_by=")) return [{ id: 1 }];
      return [];
    });

    const queues = [1, 2, 3].map(id =>
      startQueue(
        async () => {
          const wait = deferred();
          handlers.push(wait);
          return wait.promise;
        },
        { workerId: `worker-${id}`, pollMs: 100_000 }
      )
    );
    await eventually(() => handlers.length === 2);

    expect(handlers).toHaveLength(2);
    expect(running).toBe(2);
    expect(claimedWorkers.size).toBe(2);
    queues.forEach(queue => queue.stop());
    handlers.forEach(wait => wait.resolve());
  });
});
