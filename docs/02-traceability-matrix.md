# Requirements traceability

All six scoped requirements map to checks in [the Playwright spec](../tests/data-integrity.spec.js). See the [release assessment](03-release-readiness-report.md) for execution evidence.

| ID | Acceptance criteria | Priority | Test cases |
| --- | --- | --- | --- |
| REQ-01 | Accept valid batch metadata. Reject malformed JSON separately from an invalid batch ID, invalid cedent code, or empty policy list. | P1 | TC-01, TC-04 |
| REQ-02 | For each policy, retained plus ceded equals sum assured. Report exact totals per currency. Reject aggregates outside the safe integer range. | P0 | TC-01, TC-02, TC-07, TC-08 |
| REQ-03 | Accept a batch ID only once per process. Reject concurrent or later duplicates with HTTP 409, including replays with different contents. Preserve the accepted summary. | P0 | TC-03 |
| REQ-04 | Require unique policy IDs within a batch. Accept USD, EUR, GBP and BMD. Require whole minor units, a positive sum assured and nonnegative retained and ceded amounts. | P1 | TC-05, TC-06 |
| REQ-05 | Reject invalid batches as a unit. Rejected batch IDs remain available for corrected submissions. | P0 | TC-02, TC-08 |
| REQ-06 | Return the accepted summary for a known ID, including its acceptance timestamp. Return HTTP 404 for an unknown ID. | P1 | TC-01, TC-09 |
