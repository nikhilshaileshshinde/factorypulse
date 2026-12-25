-- At most one open alert per machine and kind, guaranteed by the database rather than by application code.
-- Prisma's schema language cannot express a partial index, so it exists only here.
CREATE UNIQUE INDEX "alerts_one_open_per_machine_and_kind" ON "alerts" ("machine_id", "kind") WHERE "status" = 'OPEN';
