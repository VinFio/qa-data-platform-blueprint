# Release readiness assessment

| Candidate | Verified evidence | Decision |
| --- | --- | --- |
| Baseline | Local clean install and Playwright run on Windows. Nine tests passed. | GO for the demo baseline. GitHub Actions evidence remains pending until the workflow runs on the published commit. |
| Deliberate regression | A separate local copy replaced the running ceded total with the value from the latest policy. Three tests failed (TC-01, TC-02, TC-07). Six passed. | NO-GO. A multi-policy batch can return an understated ceded amount. |

## Triage for the deliberate regression

- Reproduce with TC-01. In its USD batch, the correct ceded total is 7,502 minor units. The regression returns 1 minor unit, which is the ceded amount of the last policy only.
- Treat the failure as P0. The API accepts the batch and returns a financially incorrect summary.
- Restore accumulation and rerun the full suite. Record the Actions run and link the report when evaluating a GitHub candidate.

The distributed baseline contains the correct accumulation logic. Both candidates use synthetic data.
