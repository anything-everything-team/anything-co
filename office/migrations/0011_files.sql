CREATE TABLE IF NOT EXISTS office_mail_drafts (
  space_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  id TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  recipients TEXT NOT NULL,
  attachments TEXT NOT NULL,
  reply_to TEXT,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (space_id, person_id, id),
  FOREIGN KEY (space_id, person_id)
    REFERENCES office_members (space_id, person_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS office_mail_drafts_by_date
  ON office_mail_drafts (space_id, person_id, updated_at DESC);
