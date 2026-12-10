const { DatabaseSync } = require('node:sqlite');

function createReinsuranceStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS batches (
      batch_id TEXT PRIMARY KEY,
      summary TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS policy_records (
      batch_id TEXT NOT NULL REFERENCES batches(batch_id),
      policy_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      sum_assured_minor INTEGER NOT NULL,
      retained_amount_minor INTEGER NOT NULL,
      ceded_amount_minor INTEGER NOT NULL,
      PRIMARY KEY (batch_id, policy_id)
    ) STRICT;

    CREATE VIEW IF NOT EXISTS reporting_policies AS
      SELECT batch_id, policy_id, currency, sum_assured_minor,
             retained_amount_minor, ceded_amount_minor
      FROM policy_records;
  `);

  const findBatch = db.prepare('SELECT summary FROM batches WHERE batch_id = ?');
  const insertBatch = db.prepare(`
    INSERT INTO batches (batch_id, summary)
    VALUES (?, ?)
    ON CONFLICT (batch_id) DO NOTHING
  `);
  const insertPolicy = db.prepare(`
    INSERT INTO policy_records (
      batch_id, policy_id, currency, sum_assured_minor, retained_amount_minor, ceded_amount_minor
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  return {
    findBatch(batchId) {
      const row = findBatch.get(batchId);
      return row && JSON.parse(row.summary);
    },

    saveBatch(summary, policies) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const insert = insertBatch.run(summary.batch_id, JSON.stringify(summary));
        if (insert.changes === 1) {
          for (const policy of policies) {
            insertPolicy.run(
              summary.batch_id, policy.policy_id, policy.currency,
              policy.sum_assured_minor, policy.retained_amount_minor, policy.ceded_amount_minor,
            );
          }
        }
        db.exec('COMMIT');
        return insert.changes === 1;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    close() {
      db.close();
    },
  };
}

module.exports = { createReinsuranceStore };
