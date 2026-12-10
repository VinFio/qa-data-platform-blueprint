const { randomUUID } = require('node:crypto');
const { test, expect } = require('@playwright/test');

const ingest = '/api/v1/batches/ingest';
const lookup = id => `/api/v1/batches/${id}`;

function policy(overrides = {}) {
  return {
    policy_id: 'P-101',
    currency: 'USD',
    sum_assured_minor: 10_001,
    retained_amount_minor: 2_500,
    ceded_amount_minor: 7_501,
    ...overrides,
  };
}

function batch(policies = [policy()]) {
  return { batch_id: randomUUID(), cedent_code: 'DEMO-CEDENT', policies };
}

async function expectError(response, status, code) {
  expect(response.status()).toBe(status);
  expect(await response.json()).toMatchObject({ error_code: code });
}

test('TC-01 [REQ-01, REQ-02, REQ-06] reconciles exact amounts and reads back the accepted batch', async ({ request }) => {
  const payload = batch([
    policy(),
    policy({ policy_id: 'P-102', sum_assured_minor: 1, retained_amount_minor: 1, ceded_amount_minor: 0 }),
    policy({ policy_id: 'P-103', sum_assured_minor: 1, retained_amount_minor: 0, ceded_amount_minor: 1 }),
  ]);

  const response = await request.post(ingest, { data: payload });
  expect(response.status()).toBe(201);
  const summary = await response.json();
  expect(summary).toEqual({
    batch_id: payload.batch_id,
    cedent_code: payload.cedent_code,
    status: 'VALIDATED',
    record_count: 3,
    totals_by_currency: {
      USD: { sum_assured_minor: 10_003, retained_amount_minor: 2_501, ceded_amount_minor: 7_502 },
    },
    accepted_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
  });
  const result = await request.get(lookup(payload.batch_id));
  expect(result.status()).toBe(200);
  expect(await result.json()).toEqual(summary);
});

test('TC-02 [REQ-02, REQ-05] rejects an unreconciled batch atomically and accepts a corrected retry', async ({ request }) => {
  const payload = batch([policy(), policy({ policy_id: 'P-102', ceded_amount_minor: 7_500 })]);
  await expectError(await request.post(ingest, { data: payload }), 422, 'RECONCILIATION_MISMATCH');
  await expectError(await request.get(lookup(payload.batch_id)), 404, 'BATCH_NOT_FOUND');

  payload.policies[1].ceded_amount_minor = 7_501;
  const corrected = await request.post(ingest, { data: payload });
  expect(corrected.status()).toBe(201);
  expect(await corrected.json()).toMatchObject({
    record_count: 2,
    totals_by_currency: {
      USD: { sum_assured_minor: 20_002, retained_amount_minor: 5_000, ceded_amount_minor: 15_002 },
    },
  });
});

test('TC-03 [REQ-03] accepts one of two simultaneous submissions and preserves the original summary', async ({ request }) => {
  const payload = batch();
  const responses = await Promise.all([
    request.post(ingest, { data: payload }),
    request.post(ingest, { data: payload }),
  ]);
  expect(responses.map(response => response.status()).sort()).toEqual([201, 409]);
  const accepted = await responses.find(response => response.status() === 201).json();
  await expectError(responses.find(response => response.status() === 409), 409, 'DUPLICATE_BATCH');

  const changed = { ...payload, policies: [policy({ currency: 'EUR' })] };
  await expectError(await request.post(ingest, { data: changed }), 409, 'DUPLICATE_BATCH');
  const readBack = await request.get(lookup(payload.batch_id));
  expect(readBack.status()).toBe(200);
  expect(await readBack.json()).toEqual(accepted);
});

test('TC-04 [REQ-01] distinguishes malformed JSON from invalid batch metadata', async ({ request }) => {
  const malformed = await request.post(ingest, {
    data: Buffer.from('{"batch_id":'),
    headers: { 'Content-Type': 'application/json' },
  });
  await expectError(malformed, 400, 'MALFORMED_JSON');

  for (const [label, invalid] of [
    ['non-object body', []],
    ['missing batch ID', { ...batch(), batch_id: undefined }],
    ['wrong cedent code type', { ...batch(), cedent_code: 3 }],
    ['empty policies array', batch([])],
  ]) {
    await test.step(label, async () => {
      await expectError(await request.post(ingest, { data: invalid }), 400, 'SCHEMA_VALIDATION_FAILED');
    });
  }
});

test('TC-05 [REQ-04] rejects invalid policy records, currencies, and duplicate policy IDs', async ({ request }) => {
  for (const [label, policies, code] of [
    ['null policy', [null], 'INVALID_POLICY_DATA'],
    ['missing policy ID', [policy({ policy_id: undefined })], 'INVALID_POLICY_DATA'],
    ['unsupported currency', [policy({ currency: 'XXX' })], 'INVALID_POLICY_DATA'],
    ['duplicate policy ID', [policy(), policy()], 'DUPLICATE_POLICY'],
  ]) {
    await test.step(label, async () => {
      await expectError(await request.post(ingest, { data: batch(policies) }), 422, code);
    });
  }
});

test('TC-06 [REQ-04] rejects missing, noninteger, negative and out-of-range amounts', async ({ request }) => {
  for (const [label, fields] of [
    ['missing ceded amount', { ceded_amount_minor: undefined }],
    ['numeric string', { retained_amount_minor: '2500' }],
    ['fractional minor units', { sum_assured_minor: 10_001.5 }],
    ['zero sum assured', { sum_assured_minor: 0 }],
    ['negative retained amount', { retained_amount_minor: -1 }],
    ['negative ceded amount', { ceded_amount_minor: -1 }],
    ['unsafe integer', { sum_assured_minor: Number.MAX_SAFE_INTEGER + 1 }],
  ]) {
    await test.step(label, async () => {
      const response = await request.post(ingest, { data: batch([policy(fields)]) });
      await expectError(response, 422, 'INVALID_AMOUNT');
    });
  }
});

test('TC-07 [REQ-02] aggregates within each currency without mixing currencies', async ({ request }) => {
  const payload = batch([
    policy(),
    policy({ policy_id: 'P-102', currency: 'EUR' }),
    policy({ policy_id: 'P-103', currency: 'GBP' }),
    policy({ policy_id: 'P-104', currency: 'BMD' }),
    policy({ policy_id: 'P-105' }),
  ]);
  const response = await request.post(ingest, { data: payload });
  expect(response.status()).toBe(201);
  const summary = await response.json();
  const single = { sum_assured_minor: 10_001, retained_amount_minor: 2_500, ceded_amount_minor: 7_501 };
  expect(summary.totals_by_currency).toEqual({
    USD: { sum_assured_minor: 20_002, retained_amount_minor: 5_000, ceded_amount_minor: 15_002 },
    EUR: single,
    GBP: single,
    BMD: single,
  });
});

test('TC-08 [REQ-02, REQ-05] rejects an unsafe aggregate and leaves the batch unregistered', async ({ request }) => {
  const max = Number.MAX_SAFE_INTEGER;
  const payload = batch([
    policy({ sum_assured_minor: max, retained_amount_minor: max, ceded_amount_minor: 0 }),
    policy({ policy_id: 'P-102' }),
  ]);
  await expectError(await request.post(ingest, { data: payload }), 422, 'TOTAL_OUT_OF_RANGE');
  await expectError(await request.get(lookup(payload.batch_id)), 404, 'BATCH_NOT_FOUND');
});

test('TC-09 [REQ-06] returns a specific response for a batch that was never accepted', async ({ request }) => {
  await expectError(await request.get(lookup(randomUUID())), 404, 'BATCH_NOT_FOUND');
});
