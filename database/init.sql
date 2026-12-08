-- ============================================================
--  GiggleCalc - Database tier
--  This script runs ONLY the first time the container starts
--  with an empty data volume (Postgres entrypoint behaviour).
-- ============================================================

CREATE TABLE IF NOT EXISTS calculations (
    id          SERIAL PRIMARY KEY,
    a           DOUBLE PRECISION NOT NULL,
    op          VARCHAR(2)       NOT NULL,
    b           DOUBLE PRECISION NOT NULL,
    result      DOUBLE PRECISION,           -- NULL when the math is impossible (e.g. divide by zero)
    quip        TEXT             NOT NULL,
    served_by   VARCHAR(64)      NOT NULL,  -- hostname of the backend container that did the math
    created_at  TIMESTAMPTZ      NOT NULL DEFAULT NOW()
);

-- A seed row so the history panel is not empty on first launch
INSERT INTO calculations (a, op, b, result, quip, served_by)
VALUES (6, '*', 7, 42, 'The answer to life, the universe and everything. You''re welcome.', 'db-seed');
