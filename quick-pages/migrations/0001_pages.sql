CREATE TABLE pages (
  id TEXT PRIMARY KEY,
  edit_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  theme TEXT NOT NULL CHECK (theme IN ('paper', 'mint', 'night'))
);
