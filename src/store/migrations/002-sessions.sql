CREATE TABLE sessions (
  team text NOT NULL,
  session_id text NOT NULL,
  identity text NOT NULL,
  start_time text NOT NULL,
  PRIMARY KEY (team, session_id)
);
