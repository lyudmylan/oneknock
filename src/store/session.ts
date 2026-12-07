// The session of an agent on Claude Code and its event. It sits outside the core.

/** The event that a session is bound to. */
export interface SessionMatch {
  identity: string;
  startTime: string;
}

/** The store of sessions: each session has at most one event. */
export interface SessionStore {
  /** Binds the session to the event; an earlier binding of the session is replaced. */
  bind(sessionId: string, match: SessionMatch): Promise<void>;
  /** Removes the binding of the session, if it has one. */
  unbind(sessionId: string): Promise<void>;
  /** The event of the session, or undefined. */
  find(sessionId: string): Promise<SessionMatch | undefined>;
}

/** Holds the sessions in a map; they do not survive a restart. */
export class MemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, SessionMatch>();

  async bind(sessionId: string, match: SessionMatch): Promise<void> {
    this.sessions.set(sessionId, { identity: match.identity, startTime: match.startTime });
  }

  async unbind(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  async find(sessionId: string): Promise<SessionMatch | undefined> {
    const match = this.sessions.get(sessionId);
    return match === undefined ? undefined : { ...match };
  }
}
