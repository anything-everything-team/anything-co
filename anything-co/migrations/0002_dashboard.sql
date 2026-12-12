CREATE TABLE dashboard_sessions (hash TEXT PRIMARY KEY, subject TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX dashboard_sessions_expires ON dashboard_sessions(expires_at);
CREATE TABLE bookmarks (id TEXT PRIMARY KEY, subject TEXT NOT NULL, label TEXT NOT NULL, url TEXT NOT NULL, UNIQUE(subject,url));
CREATE INDEX bookmarks_subject ON bookmarks(subject);
