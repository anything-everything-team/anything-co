CREATE TABLE gallery_levels (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, board TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE gallery_votes (
  level TEXT NOT NULL REFERENCES gallery_levels(id) ON DELETE CASCADE,
  visitor TEXT NOT NULL,
  PRIMARY KEY(level,visitor)
);
CREATE TABLE gallery_reports (
  level TEXT NOT NULL REFERENCES gallery_levels(id) ON DELETE CASCADE,
  visitor TEXT NOT NULL,
  reason TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(level,visitor)
);
