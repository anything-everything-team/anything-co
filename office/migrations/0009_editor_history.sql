CREATE TABLE office_editor_revisions (
  sequence INTEGER PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES office_items(id) ON DELETE CASCADE,
  space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  bytes INTEGER GENERATED ALWAYS AS (length(CAST(body AS BLOB)) + length(CAST(title AS BLOB))) STORED,
  UNIQUE(item_id, revision)
);
CREATE INDEX office_editor_revisions_space ON office_editor_revisions(space_id,sequence DESC);

CREATE TRIGGER office_editor_record_revision AFTER UPDATE OF revision ON office_items
WHEN NEW.kind IN ('docs','sheets','slides') AND NEW.revision>OLD.revision
  AND (NEW.title<>OLD.title OR NEW.body<>OLD.body)
BEGIN
  INSERT INTO office_editor_revisions(item_id,space_id,revision,title,body,updated_at)
    VALUES(OLD.id,OLD.space_id,OLD.revision,OLD.title,OLD.body,OLD.updated_at);
  DELETE FROM office_editor_revisions WHERE item_id=OLD.id AND revision<NEW.revision-15;
  DELETE FROM office_editor_revisions WHERE sequence IN (
    SELECT sequence FROM (
      SELECT sequence,
        ROW_NUMBER() OVER (ORDER BY sequence DESC) AS position,
        SUM(bytes) OVER (ORDER BY sequence DESC ROWS UNBOUNDED PRECEDING) AS total_bytes
      FROM office_editor_revisions WHERE space_id=OLD.space_id
    ) WHERE position>150 OR total_bytes>10000000
  );
END;
