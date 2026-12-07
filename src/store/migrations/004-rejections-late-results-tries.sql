-- A rejected call has no team: the sender is not known.
CREATE TABLE rejected_calls (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  reason text NOT NULL
);

CREATE TABLE unknown_event_calls (
  team text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL,
  identity text NOT NULL,
  start_time text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('step', 'result'))
);

CREATE TABLE late_results (
  team text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL,
  identity text NOT NULL,
  start_time text NOT NULL,
  text text NOT NULL,
  reason text NOT NULL
);

CREATE TABLE push_tries (
  team text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL,
  level text NOT NULL CHECK (level IN ('knock', 'quiet message')),
  identity text NOT NULL,
  start_time text NOT NULL,
  text text,
  steps jsonb,
  attempt integer NOT NULL,
  answer text NOT NULL CHECK (answer IN ('accepted', 'failed'))
);

CREATE INDEX unknown_event_calls_by_team ON unknown_event_calls (team);
CREATE INDEX late_results_by_team ON late_results (team);
CREATE INDEX push_tries_by_team ON push_tries (team);
