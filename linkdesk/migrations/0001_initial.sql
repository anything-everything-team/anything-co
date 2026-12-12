CREATE TABLE links (
    slug TEXT PRIMARY KEY,
    destination TEXT NOT NULL,
    owner_id TEXT,
    created_at INTEGER NOT NULL
);

CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    read_token_hash TEXT NOT NULL,
    ciphertext TEXT NOT NULL,
    iv TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE INDEX notes_by_expiry ON notes (expires_at);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE INDEX sessions_by_expiry ON sessions (expires_at);

CREATE TABLE login_challenges (
    nonce_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
);

CREATE INDEX challenges_by_expiry ON login_challenges (expires_at);
