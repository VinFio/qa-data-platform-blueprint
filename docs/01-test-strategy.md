# Test strategy

The exercise validates ingestion and retrieval of synthetic policy batches against a local HTTP mock. The highest-risk outcomes are incorrect ceded totals, duplicate acceptance, and partially accepted batches.

## Risk and coverage

| Risk | Effect | Priority | Verification |
| --- | --- | --- | --- |
| Incorrect reconciliation or totals | Downstream reports use incorrect amounts | P0 | Reconcile whole minor units per policy, check all totals by currency, reject totals outside the safe integer range |
| Duplicate acceptance | A batch may be counted twice or overwritten | P0 | Submit two requests concurrently, replay altered input, check original summary |
| Partial acceptance | A rejected submission may leave a retrievable record or block correction | P0 | Submit a batch with a valid record followed by an invalid one, verify absence, retry the same ID with corrected data |
| Invalid metadata or record data | Downstream systems receive invalid input or ambiguous errors | P1 | Distinguish invalid JSON from invalid metadata and policy data, exercise numeric boundaries |
| Inconsistent read-back | Consumers see incorrect totals or an unexpected record | P1 | Compare the accepted response with the retrieved summary, exercise an unknown ID |

The [traceability matrix](02-traceability-matrix.md) lists the requirements and test cases. The scope excludes real cedent integrations, treaty rules, cross-process persistence, authentication, throughput, and production monitoring.

## Release criteria for the exercise

1. The candidate builds from the committed lockfile and the health endpoint responds.
2. All P0 and P1 tests pass on the candidate. A GitHub release decision requires GitHub Actions evidence for that commit.
3. No observed P0 or P1 regression remains unresolved. Capture the expected and actual responses and the report location when a check fails.

The release criteria apply to the demo candidate. Production acceptance would require validation of the real deployment and its operational controls.
