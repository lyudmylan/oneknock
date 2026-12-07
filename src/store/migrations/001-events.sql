CREATE TABLE events (
  team text NOT NULL,
  identity text NOT NULL,
  start_time text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  state text NOT NULL CHECK (state IN ('open', 'closed')),
  arrived_at timestamptz,
  knocked boolean NOT NULL DEFAULT false,
  has_result boolean NOT NULL DEFAULT false,
  PRIMARY KEY (team, identity, start_time)
);

CREATE TABLE steps (
  team text NOT NULL,
  identity text NOT NULL,
  start_time text NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  call text NOT NULL,
  output text NOT NULL,
  FOREIGN KEY (team, identity, start_time) REFERENCES events (team, identity, start_time) ON DELETE CASCADE
);

CREATE INDEX steps_by_event ON steps (team, identity, start_time, seq);
