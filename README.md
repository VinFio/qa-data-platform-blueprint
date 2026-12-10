# Reinsurance Data Platform | QA Portfolio

[![API data integrity](https://github.com/VinFio/qa-data-platform-blueprint/actions/workflows/qa-ci-pipeline.yml/badge.svg?branch=main)](https://github.com/VinFio/qa-data-platform-blueprint/actions/workflows/qa-ci-pipeline.yml)

A QA portfolio project for a simulated life reinsurance policy batch API. The service accepts synthetic policy records, checks that retained and ceded amounts reconcile, and reports totals by currency. The end-to-end checks follow a synthetic CSV through the HTTP API into SQLite and verify the SQL reporting view.

The project shows how to turn data integrity risks into acceptance criteria, traceable automated checks, and a release decision. A deliberately broken build was also tested to confirm that the suite detects an incorrect ceded total.

| Evidence | Contents |
| --- | --- |
| [Test strategy](docs/01-test-strategy.md) | Scope, risk priorities, and release criteria |
| [Requirements traceability](docs/02-traceability-matrix.md) | Nine requirements mapped to twelve Playwright tests |
| [Release assessment](docs/03-release-readiness-report.md) | Verified local results and the simulated No-Go decision |
| [API tests](tests/data-integrity.spec.js) | Reconciliation, per-currency totals, duplicate requests, atomic rejection, and invalid input |
| [CSV-to-SQLite tests](tests/csv-reconciliation.spec.js) | Policy-level reconciliation, offsetting reporting errors, and rollback on a mid-write failure |

## Run the checks

Requires Node.js 24 or newer. The test runner starts and stops the local mock.

```bash
npm ci
npm test
npm run report
```

The tests send HTTP requests. Browser installation is unnecessary. The mock listens at `127.0.0.1:4010` by default. To use a different local port, set the `PORT` environment variable before running the suite.

## Reproduce the reporting discrepancy

```bash
npm test -- tests/csv-reconciliation.spec.js
```

TC-11 models a reporting query that omits one USD policy and duplicates a different USD policy with the same amounts. The row counts and all three financial totals per currency still match. Comparing policy IDs and fields exposes both discrepancies. TC-12 forces a failure during the second policy insert and checks that the database rolls back the batch and accepts a corrected retry.

## GitHub Actions


The [workflow](.github/workflows/qa-ci-pipeline.yml) runs on pushes and pull requests targeting `main` and supports manual runs. Each test run produces an HTML report and JUnit XML under the **api-data-integrity-reports** artifact. A failing test returns a failing check. To require that check before a merge, configure the repository's branch protection or ruleset.

[First published baseline run](https://github.com/VinFio/qa-data-platform-blueprint/actions/runs/48514750815).

## Model assumptions

The mock uses an in-memory SQLite database by default. Set `REINSURANCE_DB_PATH` to a local filename to preserve batches across runs. Batch IDs are unique within each database. Monetary fields use integer minor units and totals are grouped by currency. The CSV parser is part of the ingestion fixture. The public API accepts JSON. Treaty rules, FX conversions, cloud deployment, and production controls are outside the exercise.

AI assisted with the implementation and documentation. The repository records the results of executed tests and a deliberately introduced regression.
