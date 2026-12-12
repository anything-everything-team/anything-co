ALTER TABLE spaces ADD COLUMN owner_key TEXT;
CREATE TABLE workspace_invites (
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  label TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('viewer','editor')),
  used_at TEXT,
  PRIMARY KEY(space_id,id),
  UNIQUE(space_id,token_hash)
);
CREATE TABLE workspace_versions (
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  data TEXT NOT NULL,
  saved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(space_id,revision)
);
INSERT INTO workspace_versions (space_id,revision,data) SELECT id,revision,data FROM spaces;
CREATE TRIGGER initial_workspace_version AFTER INSERT ON spaces BEGIN
  INSERT INTO workspace_versions(space_id,revision,data) VALUES(NEW.id,NEW.revision,NEW.data);
END;
CREATE TRIGGER save_workspace_version AFTER UPDATE OF revision ON spaces WHEN NEW.revision > OLD.revision BEGIN
  INSERT INTO workspace_versions(space_id,revision,data) VALUES(NEW.id,NEW.revision,NEW.data);
  DELETE FROM workspace_versions WHERE space_id=NEW.id AND revision <= NEW.revision-60;
END;
