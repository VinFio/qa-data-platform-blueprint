const { parse } = require('csv-parse/sync');

const amountFields = ['sum_assured_minor', 'retained_amount_minor', 'ceded_amount_minor'];
const policyFields = ['policy_id', 'currency', ...amountFields];

function parsePolicyCsv(csv) {
  const policies = parse(csv, {
    bom: true,
    skip_empty_lines: true,
    columns(headers) {
      if (headers.length !== policyFields.length
          || new Set(headers).size !== policyFields.length
          || !headers.every(header => policyFields.includes(header))) {
        throw new Error('CSV must have one column for each policy field.');
      }
      return headers;
    },
  });
  const ids = new Set();
  for (const policy of policies) {
    if (ids.has(policy.policy_id)) {
      throw new Error(`Duplicate policy ID in the source CSV: ${policy.policy_id}`);
    }
    ids.add(policy.policy_id);
    for (const field of amountFields) {
      const amount = Number(policy[field]);
      if (!/^-?\d+$/.test(policy[field]) || !Number.isSafeInteger(amount)) {
        throw new Error(`Invalid minor-unit amount for ${policy.policy_id} in ${field}.`);
      }
      policy[field] = amount;
    }
  }
  return policies;
}

function reconcilePolicies(expectedPolicies, actualRows) {
  const expectedById = new Map(expectedPolicies.map(policy => [policy.policy_id, policy]));
  const actualById = new Map();
  for (const row of actualRows) {
    const occurrences = actualById.get(row.policy_id) ?? [];
    occurrences.push(row);
    actualById.set(row.policy_id, occurrences);
  }

  const differences = [];
  for (const policy of expectedPolicies) {
    if (!actualById.has(policy.policy_id)) {
      differences.push({ policyId: policy.policy_id, reason: 'MISSING_POLICY' });
    }
  }
  for (const [policyId, rows] of actualById) {
    const expected = expectedById.get(policyId);
    if (!expected) {
      differences.push({ policyId, reason: 'UNEXPECTED_POLICY' });
    }
    if (rows.length > 1) {
      differences.push({ policyId, reason: 'DUPLICATE_POLICY', occurrences: rows.length });
    }
    if (expected) {
      for (const field of ['currency', ...amountFields]) {
        if (rows.some(row => row[field] !== expected[field])) {
          differences.push({ policyId, reason: 'FIELD_MISMATCH', field });
        }
      }
    }
  }
  return differences;
}

module.exports = { parsePolicyCsv, reconcilePolicies };
