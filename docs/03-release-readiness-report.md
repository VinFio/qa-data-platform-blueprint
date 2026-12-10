# Release readiness assessment

| Candidate | Verified evidence | Decision |
| --- | --- | --- |
| Published API baseline | Nine local checks passed. [GitHub Actions ran successfully](https://github.com/VinFio/qa-data-platform-blueprint/actions/runs/48514750815) on commit `5653831` and uploaded the HTML and JUnit reports. | GO for the published demo baseline. |
| CSV-to-SQLite candidate | Twelve local checks passed on Windows with Node.js 24. TC-11 shows offsetting omissions and duplicates. TC-12 verifies rollback and successful retry. | Wait for GitHub Actions on the pull request before merging the candidate. |
| Deliberate reporting regression | A separate copy of the SQL view omitted `POL-1002` and returned `POL-1001` twice. TC-10 failed. The expected row counts and financial totals by currency stayed the same in TC-11. | NO-GO. A balancing summary can hide an incorrect policy population. |
| Deliberate API reconciliation regression | A separate local copy replaced the running ceded total with the value from the latest policy. Three tests failed (TC-01, TC-02, TC-07). Six passed. | NO-GO. A multi-policy batch can return an understated ceded amount. |

## Triage for the deliberate regression

- Reproduce with TC-01. In its USD batch, the correct ceded total is 7,502 minor units. The regression returns 1 minor unit, which is the ceded amount of the last policy only.
- Treat the failure as P0. The API accepts the batch and returns a financially incorrect summary.
- Restore accumulation and rerun the full suite. Record the Actions run and link the report when evaluating a GitHub candidate.

The checked-in code contains the correct ceded accumulation and reporting query. All scenarios use synthetic data.
