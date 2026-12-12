CREATE TABLE owner (id INTEGER PRIMARY KEY CHECK (id = 1), subject TEXT NOT NULL);
CREATE TABLE challenges (hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE sessions (hash TEXT PRIMARY KEY, subject TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX challenges_expiration ON challenges (expires_at);
CREATE INDEX sessions_expiration ON sessions (expires_at);
CREATE TABLE site (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL, revision INTEGER NOT NULL);
