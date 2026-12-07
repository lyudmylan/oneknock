-- The tokens that the MCP tool makes. A row holds the hash of the token (SHA-256, hex), never the token.
CREATE TABLE tokens (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team text NOT NULL,
  hash text NOT NULL UNIQUE CHECK (hash ~ '^[0-9a-f]{64}$'),
  sender text NOT NULL CHECK (sender IN ('detector', 'agent')),
  at timestamptz NOT NULL
);

-- The record of the making of a token: the time, the team and the sender; neither the token nor its hash.
CREATE TABLE token_makings (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team text NOT NULL,
  at timestamptz NOT NULL,
  sender text NOT NULL CHECK (sender IN ('detector', 'agent'))
);

CREATE INDEX token_makings_by_team ON token_makings (team);
