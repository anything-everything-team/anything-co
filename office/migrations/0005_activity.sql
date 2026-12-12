CREATE TABLE office_activity (
 id INTEGER PRIMARY KEY, space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
 item_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('created','updated','removed')),
 happened TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX office_activity_recent ON office_activity(space_id,id DESC);
CREATE TRIGGER office_activity_insert AFTER INSERT ON office_items BEGIN
  INSERT INTO office_activity(space_id,item_id,kind,title,action) VALUES(NEW.space_id,NEW.id,NEW.kind,NEW.title,'created');
  DELETE FROM office_activity WHERE space_id=NEW.space_id AND id < COALESCE((SELECT id FROM office_activity WHERE space_id=NEW.space_id ORDER BY id DESC LIMIT 1 OFFSET 149),0);
END;
CREATE TRIGGER office_activity_update AFTER UPDATE OF revision ON office_items WHEN NEW.revision<>OLD.revision BEGIN
  INSERT INTO office_activity(space_id,item_id,kind,title,action) VALUES(NEW.space_id,NEW.id,NEW.kind,NEW.title,'updated');
  DELETE FROM office_activity WHERE space_id=NEW.space_id AND id < COALESCE((SELECT id FROM office_activity WHERE space_id=NEW.space_id ORDER BY id DESC LIMIT 1 OFFSET 149),0);
END;
CREATE TRIGGER office_activity_remove AFTER DELETE ON office_items WHEN EXISTS(SELECT 1 FROM office_spaces WHERE id=OLD.space_id) BEGIN
  INSERT INTO office_activity(space_id,item_id,kind,title,action) VALUES(OLD.space_id,OLD.id,OLD.kind,OLD.title,'removed');
  DELETE FROM office_activity WHERE space_id=OLD.space_id AND id < COALESCE((SELECT id FROM office_activity WHERE space_id=OLD.space_id ORDER BY id DESC LIMIT 1 OFFSET 149),0);
END;
