CREATE TABLE IF NOT EXISTS office_drive_items (
  space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  parent_id TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('file', 'folder')),
  name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL DEFAULT 0 CHECK (size >= 0),
  author_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  trashed_by TEXT,
  PRIMARY KEY (space_id, id)
);

CREATE INDEX IF NOT EXISTS office_drive_parent
  ON office_drive_items (space_id, parent_id);

CREATE TABLE IF NOT EXISTS office_drive_blobs (
  space_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  contents BLOB NOT NULL,
  PRIMARY KEY (space_id, item_id),
  FOREIGN KEY (space_id, item_id) REFERENCES office_drive_items (space_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS office_drive_stars (
  space_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  PRIMARY KEY (space_id, item_id, person_id),
  FOREIGN KEY (space_id, item_id) REFERENCES office_drive_items (space_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS office_mail_messages (
  space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  attachments TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (space_id, id)
);

CREATE INDEX IF NOT EXISTS office_mail_threads
  ON office_mail_messages (space_id, thread_id, sent_at);

CREATE TABLE IF NOT EXISTS office_mail_parties (
  space_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  name TEXT NOT NULL,
  is_recipient INTEGER NOT NULL CHECK (is_recipient IN (0, 1)),
  read_at TEXT,
  archived_at TEXT,
  PRIMARY KEY (space_id, message_id, person_id),
  FOREIGN KEY (space_id, message_id) REFERENCES office_mail_messages (space_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS office_mail_parties_by_person
  ON office_mail_parties (space_id, person_id, message_id);
