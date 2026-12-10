const { once } = require('node:events');
const { mkdir, readFile } = require('node:fs/promises');
const { dirname, join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test: base, expect } = require('@playwright/test');
const { createReinsuranceServer } = require('../app/mock-reinsurance-api');
const { parsePolicyCsv, reconcilePolicies } = require('./fixtures/policy-reconciliation');

const test = base.extend({
  pipeline: async ({ request }, use, testInfo) => {
    const databasePath = testInfo.outputPath('reinsurance.sqlite');
    await mkdir(dirname(databasePath), { recursive: true });

    const csv = await readFile(join(__dirname, 'fixtures', 'policy-batch.csv'));
    const policies = parsePolicyCsv(csv);
    const batch = { batch_id: 'CSV-BATCH-01', cedent_code: 'DEMO-CEDENT', policies };

    const server = createReinsuranceServer(databasePath);
    let database;
    try {
      const listening = once(server, 'listening');
      server.listen(0, '127.0.0.1');
      await listening;

      const url = `http://127.0.0.1:${server.address().port}/api/v1/batches`;
      database = new DatabaseSync(databasePath);
      await use({
        batch,
        database,
        ingest: () => request.post(`${url}/ingest`, { data: batch }),
        readSummary: () => request.get(`${url}/${batch.batch_id}`),
        reportingRows: () => database.prepare(`
          SELECT policy_id, currency, sum_assured_minor, retained_amount_minor, ceded_amount_minor
          FROM reporting_policies
          WHERE batch_id = ?
          ORDER BY policy_id
        `).all(batch.batch_id),
      });
    } finally {
      database?.close();
      if (server.listening) {
        await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve());
        });
      }
    }
  },
});

test('TC-10 [REQ-07] reconciles the source CSV with persisted reporting rows', async ({ pipeline }) => {
  const response = await pipeline.ingest();

  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({
    batch_id: 'CSV-BATCH-01',
    record_count: 3,
    totals_by_currency: {
      USD: { sum_assured_minor: 20_002, retained_amount_minor: 5_000, ceded_amount_minor: 15_002 },
      EUR: { sum_assured_minor: 12_000, retained_amount_minor: 5_000, ceded_amount_minor: 7_000 },
    },
  });
  const rows = pipeline.reportingRows();
  expect(rows.map(row => row.policy_id)).toEqual(['POL-1001', 'POL-1002', 'POL-1003']);
  expect(reconcilePolicies(pipeline.batch.policies, rows)).toEqual([]);
});

test('TC-11 [REQ-08] detects a dropped and duplicated policy even when currency totals match', async ({ pipeline }) => {
  expect((await pipeline.ingest()).status()).toBe(201);
  const aggregates = () => pipeline.database.prepare(`
    SELECT currency, COUNT(*) AS row_count, SUM(sum_assured_minor) AS sum_assured_minor,
           SUM(retained_amount_minor) AS retained_amount_minor, SUM(ceded_amount_minor) AS ceded_amount_minor
    FROM reporting_policies
    WHERE batch_id = ?
    GROUP BY currency
    ORDER BY currency
  `).all(pipeline.batch.batch_id);
  const before = aggregates();

  // Model a downstream query regression while leaving the ingested rows intact.
  pipeline.database.exec(`
    DROP VIEW reporting_policies;
    CREATE VIEW reporting_policies AS
      SELECT * FROM policy_records WHERE policy_id <> 'POL-1002'
      UNION ALL
      SELECT * FROM policy_records WHERE policy_id = 'POL-1001';
  `);

  expect(aggregates()).toEqual(before);
  expect(reconcilePolicies(pipeline.batch.policies, pipeline.reportingRows())).toEqual([
    { policyId: 'POL-1002', reason: 'MISSING_POLICY' },
    { policyId: 'POL-1001', reason: 'DUPLICATE_POLICY', occurrences: 2 },
  ]);
});

test('TC-12 [REQ-09] rolls back a mid-write failure and accepts a retry of the same CSV batch', async ({ pipeline }) => {
  pipeline.database.exec(`
    CREATE TRIGGER reject_second_policy
    BEFORE INSERT ON policy_records
    WHEN NEW.policy_id = 'POL-1002'
    BEGIN
      SELECT RAISE(ABORT, 'Simulated failure on the second policy');
    END;
  `);

  const failed = await pipeline.ingest();
  expect(failed.status()).toBe(500);
  expect(await failed.json()).toMatchObject({ error_code: 'INGESTION_FAILED' });
  expect((await pipeline.readSummary()).status()).toBe(404);
  expect(pipeline.reportingRows()).toEqual([]);

  pipeline.database.exec('DROP TRIGGER reject_second_policy');
  expect((await pipeline.ingest()).status()).toBe(201);
  expect(reconcilePolicies(pipeline.batch.policies, pipeline.reportingRows())).toEqual([]);
});
