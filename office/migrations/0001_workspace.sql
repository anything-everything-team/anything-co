CREATE TABLE office_people (id TEXT PRIMARY KEY, subject TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE office_sessions (hash TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES office_people(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX office_sessions_expiry ON office_sessions(expires);
CREATE TABLE office_spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES office_people(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX office_spaces_owner ON office_spaces(owner_id);
CREATE TABLE office_invites (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('editor','viewer')),
  uses INTEGER NOT NULL DEFAULT 0, max_uses INTEGER NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX office_invites_space ON office_invites(space_id);
CREATE TABLE office_members (
  space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES office_people(id), role TEXT NOT NULL CHECK(role IN ('owner','editor','viewer')),
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, invite_id TEXT REFERENCES office_invites(id),
  PRIMARY KEY(space_id,person_id)
);
CREATE INDEX office_members_person ON office_members(person_id);
CREATE TRIGGER office_invite_claimed AFTER INSERT ON office_members WHEN NEW.invite_id IS NOT NULL BEGIN
  UPDATE office_invites SET uses=uses+1 WHERE id=NEW.invite_id;
END;
CREATE TABLE office_items (
  id TEXT PRIMARY KEY, space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  author_id TEXT NOT NULL REFERENCES office_people(id)
);
CREATE INDEX office_items_type ON office_items(space_id,kind,updated_at DESC);
