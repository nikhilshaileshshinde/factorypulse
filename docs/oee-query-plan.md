# How the OEE query uses its index

Measured with `EXPLAIN (ANALYZE, BUFFERS)` on PostgreSQL 17 in Docker on a laptop: 1,382,400 readings (48 hours, 205 MB with indexes), OEE of one 8-hour shift for Line 1 (4 machines, 115,200 readings). Third run of each, so the cache is warm.

| Version | Access path | 8 KB pages read | Time |
| --- | --- | --- | --- |
| 1. Shift window joined inside the query | Sequential scan of all telemetry | 12,922 | 636 ms |
| 2. Window passed as parameters, no index | Sequential scan, once per machine | 51,680 | 468 ms |
| 3. Window passed as parameters, index on `(machine_id, ts DESC)` | Bitmap index scan, once per machine | 9,426 | 342 ms |

## What went wrong in version 1

The index existed, and Postgres did not use it. The query joined `shifts` to work out the start and end time, so while planning, the range was unknown. Postgres fell back on a default guess (about 1 row in 9), and for that many rows a full scan is the cheaper choice.

The fix was to look up the shift window first, in its own small query, and pass the two timestamps as parameters. The planner then compares them with its statistics and sees that each machine contributes about 28,000 rows. Its estimate in version 3 (28,373) is close to the truth (28,800).

## What is left

Version 3 grows with the length of the shift, not with the size of the table, which is what matters as history accumulates. Most of the remaining time goes into the window functions over 115,200 rows. The next step would be a table of 1-minute totals per machine, which would cut the rows by a factor of 60.
