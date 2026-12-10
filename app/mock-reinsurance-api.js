const http = require('node:http');

const { createReinsuranceStore } = require('./reinsurance-store');

const currencies = new Set(['USD', 'GBP', 'EUR', 'BMD']);
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function reject(res, status, code, message) {
  return sendJson(res, status, { error_code: code, message });
}

function isId(value) {
  return typeof value === 'string' && idPattern.test(value);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ingestBatch(res, body, store) {
  let batch;
  try {
    batch = JSON.parse(body);
  } catch {
    return reject(res, 400, 'MALFORMED_JSON', 'Request body must be valid JSON.');
  }

  if (!isObject(batch) || !isId(batch.batch_id) || !isId(batch.cedent_code)
      || !Array.isArray(batch.policies) || batch.policies.length === 0) {
    return reject(res, 400, 'SCHEMA_VALIDATION_FAILED', 'Provide a batch ID, a cedent code, and at least one policy.');
  }
  if (store.findBatch(batch.batch_id)) {
    return reject(res, 409, 'DUPLICATE_BATCH', 'This batch ID has already been accepted.');
  }

  const policyIds = new Set();
  const totals = new Map();
  for (const policy of batch.policies) {
    if (!isObject(policy) || !isId(policy.policy_id) || !currencies.has(policy.currency)) {
      return reject(res, 422, 'INVALID_POLICY_DATA', 'Provide a policy ID and a supported currency.');
    }
    if (policyIds.has(policy.policy_id)) {
      return reject(res, 422, 'DUPLICATE_POLICY', 'Policy IDs must be unique within a batch.');
    }
    policyIds.add(policy.policy_id);

    const { sum_assured_minor: assured, retained_amount_minor: retained, ceded_amount_minor: ceded } = policy;
    if (![assured, retained, ceded].every(Number.isSafeInteger) || assured <= 0 || retained < 0 || ceded < 0) {
      return reject(res, 422, 'INVALID_AMOUNT', 'Use whole minor units with a positive sum assured and nonnegative shares.');
    }
    if (retained !== assured - ceded) {
      return reject(res, 422, 'RECONCILIATION_MISMATCH', 'Retained and ceded amounts must add up to the sum assured.');
    }

    const current = totals.get(policy.currency) ?? { assured: 0, retained: 0, ceded: 0 };
    const next = { assured: current.assured + assured, retained: current.retained + retained, ceded: current.ceded + ceded };
    if (!Object.values(next).every(Number.isSafeInteger)) {
      return reject(res, 422, 'TOTAL_OUT_OF_RANGE', 'The total for a currency exceeds the supported range.');
    }
    totals.set(policy.currency, next);
  }

  const totalsByCurrency = Object.fromEntries([...totals].map(([currency, total]) => [currency, {
    sum_assured_minor: total.assured,
    retained_amount_minor: total.retained,
    ceded_amount_minor: total.ceded,
  }]));
  const summary = {
    batch_id: batch.batch_id,
    cedent_code: batch.cedent_code,
    status: 'VALIDATED',
    record_count: batch.policies.length,
    totals_by_currency: totalsByCurrency,
    accepted_at: new Date().toISOString(),
  };

  if (!store.saveBatch(summary, batch.policies)) {
    return reject(res, 409, 'DUPLICATE_BATCH', 'This batch ID has already been accepted.');
  }
  return sendJson(res, 201, summary);
}

function createReinsuranceServer(databasePath = ':memory:') {
  const store = createReinsuranceStore(databasePath);
  const server = http.createServer({ rejectNonStandardBodyWrites: true }, (req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      return sendJson(res, 200, { status: 'UP' });
    }
    if (req.method === 'POST' && req.url === '/api/v1/batches/ingest') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        try {
          ingestBatch(res, body, store);
        } catch (error) {
          console.error('Batch storage failed:', error.message);
          reject(res, 500, 'INGESTION_FAILED', 'The batch could not be saved.');
        }
      });
      return;
    }
    const lookup = req.method === 'GET' && req.url.match(/^\/api\/v1\/batches\/([A-Za-z0-9_-]{1,64})$/);
    if (lookup) {
      const summary = store.findBatch(lookup[1]);
      return summary ? sendJson(res, 200, summary) : reject(res, 404, 'BATCH_NOT_FOUND', 'No accepted batch exists for this ID.');
    }
    return reject(res, 404, 'ROUTE_NOT_FOUND', 'This route does not exist.');
  });
  server.on('close', () => store.close());
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 4010);
  createReinsuranceServer(process.env.REINSURANCE_DB_PATH).listen(port, '127.0.0.1');
}

module.exports = { createReinsuranceServer };
