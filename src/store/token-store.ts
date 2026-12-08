// The store of the tokens that the MCP tool makes, in memory and on PostgreSQL. It sits outside the core; the
// store holds the hash of a token with its team and its sender, and never the token.

import { createHash } from "node:crypto";

import { FIRST_TEAM, type Pool } from "./postgres.ts";

/** The senders of a team that get a token: the detector and the agent. A sender is a label; it gives no right. */
export const SENDERS = ["detector", "agent"] as const;
export type Sender = (typeof SENDERS)[number];

/** A stored token: its hash (SHA-256, hex), its team, its sender and the time of its making. */
export interface StoredToken {
  hash: string;
  team: string;
  sender: Sender;
  at: Date;
}

/** One row of the record of the making of a token. It holds neither the token nor its hash. */
export interface TokenMaking {
  team: string;
  at: Date;
  sender: Sender;
}

/** The hash of a token as it is stored. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface TokenStore {
  /** Stores the hash for the team of this store, and writes one row of the record of the making. */
  add(hash: string, sender: Sender, at: Date): Promise<void>;
  /** The stored tokens of each team. */
  all(): Promise<StoredToken[]>;
  /** The one stored token with this hash, or undefined: the check of a call reads one row, not all of them. */
  find(hash: string): Promise<StoredToken | undefined>;
  /** The rows of the record of the making, of the team of this store, in the order of their writing. */
  makings(): Promise<TokenMaking[]>;
  /** The same store for another team. */
  forTeam(team: string): TokenStore;
}

interface Shared {
  tokens: StoredToken[];
  makings: TokenMaking[];
}

/** Holds the rows in lists; they do not survive a restart. It is for the tests and for a process with no database. */
export class MemoryTokenStore implements TokenStore {
  private readonly team: string;
  private readonly shared: Shared;

  constructor(team: string = FIRST_TEAM, shared: Shared = { tokens: [], makings: [] }) {
    this.team = team;
    this.shared = shared;
  }

  async add(hash: string, sender: Sender, at: Date): Promise<void> {
    this.shared.tokens.push({ hash, team: this.team, sender, at });
    this.shared.makings.push({ team: this.team, at, sender });
  }

  async all(): Promise<StoredToken[]> {
    return structuredClone(this.shared.tokens);
  }

  async find(hash: string): Promise<StoredToken | undefined> {
    return structuredClone(this.shared.tokens.find((row) => row.hash === hash));
  }

  async makings(): Promise<TokenMaking[]> {
    return structuredClone(this.shared.makings.filter((making) => making.team === this.team));
  }

  forTeam(team: string): TokenStore {
    return new MemoryTokenStore(team, this.shared);
  }
}

/** Keeps the rows in PostgreSQL. Each row holds its team. */
export class PostgresTokenStore implements TokenStore {
  private readonly pool: Pool;
  private readonly team: string;

  constructor(pool: Pool, team: string = FIRST_TEAM) {
    this.pool = pool;
    this.team = team;
  }

  async add(hash: string, sender: Sender, at: Date): Promise<void> {
    // One statement: the token and the row of its making are written together or not at all.
    await this.pool.query(
      `WITH made AS (INSERT INTO tokens (team, hash, sender, at) VALUES ($1, $2, $3, $4))
       INSERT INTO token_makings (team, at, sender) VALUES ($1, $4, $3)`,
      [this.team, hash, sender, at],
    );
  }

  async all(): Promise<StoredToken[]> {
    const result = await this.pool.query<StoredToken>("SELECT hash, team, sender, at FROM tokens ORDER BY seq");
    return result.rows.map((row) => ({ hash: row.hash, team: row.team, sender: row.sender, at: row.at }));
  }

  async find(hash: string): Promise<StoredToken | undefined> {
    const result = await this.pool.query<StoredToken>(
      "SELECT hash, team, sender, at FROM tokens WHERE hash = $1",
      [hash],
    );
    const row = result.rows[0];
    return row === undefined ? undefined : { hash: row.hash, team: row.team, sender: row.sender, at: row.at };
  }

  async makings(): Promise<TokenMaking[]> {
    const result = await this.pool.query<TokenMaking>(
      "SELECT team, at, sender FROM token_makings WHERE team = $1 ORDER BY seq",
      [this.team],
    );
    return result.rows.map((row) => ({ team: row.team, at: row.at, sender: row.sender }));
  }

  forTeam(team: string): TokenStore {
    return new PostgresTokenStore(this.pool, team);
  }
}
