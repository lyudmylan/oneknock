CREATE TABLE judgements (
  team text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  moment text NOT NULL CHECK (moment IN ('event', 'result', 'time limit')),
  at timestamptz NOT NULL,
  identity text NOT NULL,
  start_time text NOT NULL,
  event jsonb,
  result_text text,
  inconclusive boolean,
  steps jsonb NOT NULL,
  knowledge jsonb NOT NULL,
  rules jsonb NOT NULL,
  model jsonb,
  instruction text,
  threshold double precision,
  time_limit_seconds double precision,
  rule text NOT NULL,
  confidence double precision,
  model_output text,
  model_name text,
  cost double precision,
  action text NOT NULL CHECK (action IN ('knock', 'quiet message', 'none'))
);

CREATE INDEX judgements_by_day ON judgements (team, at);
