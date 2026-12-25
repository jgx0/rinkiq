-- Keep existing user IDs, memberships, history and device checkpoints intact.
CREATE TABLE credentials (
  user TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  setup_hash TEXT UNIQUE,
  setup_until INTEGER,
  invited_by_team TEXT REFERENCES teams(id),
  CHECK ((setup_hash IS NULL) = (setup_until IS NULL))
);
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  user TEXT NOT NULL REFERENCES credentials(user) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE INDEX sessions_by_user ON sessions(user);
