# Reinsurance Data Platform | QA Portfolio

A QA portfolio project for a simulated life reinsurance policy batch API. The service accepts synthetic policy records, checks that retained and ceded amounts reconcile, and reports totals by currency.

The project shows how to turn data integrity risks into acceptance criteria, traceable automated checks, and a release decision. A deliberately broken build was also tested to confirm that the suite detects an incorrect ceded total.

| Evidence | Contents |
| --- | --- |
| [Test strategy](docs/01-test-strategy.md) | Scope, risk priorities, and release criteria |
| [Requirements traceability](docs/02-traceability-matrix.md) | Six scoped requirements linked to nine Playwright API tests |
| [Release assessment](docs/03-release-readiness-report.md) | Verified local results and the simulated No-Go decision |
| [Playwright tests](tests/data-integrity.spec.js) | Reconciliation, per-currency totals, duplicate requests, atomic rejection, and invalid input |

## Run the checks

Requires Node.js 24 or newer. The test runner starts and stops the local mock.

```bash
npm ci
npm test
npm run report
```

The tests send HTTP requests. Browser installation is unnecessary. The mock listens at `127.0.0.1:4010` by default. To use a different local port, set the `PORT` environment variable before running the suite.

## GitHub Actions

The [workflow](.github/workflows/qa-ci-pipeline.yml) runs on pushes and pull requests targeting `main` and supports manual runs. Each test run produces an HTML report and JUnit XML under the **api-data-integrity-reports** artifact. A failing test returns a failing check. To require that check before a merge, configure the repository's branch protection or ruleset.

## Model assumptions

The API stores accepted batch summaries in memory until the mock stops. Batch IDs are globally unique for that process. Monetary fields use integer minor units and totals are grouped by currency. Treaty-specific terms, FX conversions, durable storage, and production controls are outside the exercise.

AI assisted with the implementation and documentation. The repository records the results of executed tests and a deliberately introduced regression.
