CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  host_hash TEXT NOT NULL,
  guest_hash TEXT NOT NULL,
  codes TEXT NOT NULL,
  expires INTEGER NOT NULL,
  joined INTEGER NOT NULL DEFAULT 0,
  round INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  finished TEXT NOT NULL DEFAULT '',
  last TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX rooms_expiry ON rooms(expires);
