CREATE TABLE forms (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  questions TEXT NOT NULL,
  open INTEGER NOT NULL DEFAULT 1 CHECK (open IN (0,1))
);
CREATE TABLE responses (
  id INTEGER PRIMARY KEY,
  form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  answers TEXT NOT NULL
);
CREATE INDEX responses_form ON responses(form_id,id);
