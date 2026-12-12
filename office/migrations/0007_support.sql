CREATE TABLE office_support_intake (
  space_id TEXT PRIMARY KEY REFERENCES office_spaces(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE office_support_tickets (
  space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  requester_id TEXT REFERENCES office_people(id),
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in-progress','waiting','resolved')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
  assignee_id TEXT REFERENCES office_people(id),
  last_actor TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(space_id,id)
);
CREATE INDEX office_support_recent ON office_support_tickets(space_id,updated_at DESC,id);
CREATE INDEX office_support_requesters ON office_support_tickets(space_id,requester_id,updated_at DESC);

CREATE TABLE office_support_events (
  id INTEGER PRIMARY KEY,
  space_id TEXT NOT NULL,
  ticket_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('reply','status','priority','assignee')),
  author TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(space_id,ticket_id) REFERENCES office_support_tickets(space_id,id) ON DELETE CASCADE
);
CREATE INDEX office_support_timeline ON office_support_events(space_id,ticket_id,id);

CREATE TABLE office_support_receipts (
  space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  address_hash TEXT NOT NULL,
  submitted_at INTEGER NOT NULL,
  PRIMARY KEY(space_id,id)
);
CREATE INDEX office_support_receipts_space ON office_support_receipts(space_id,submitted_at);
CREATE INDEX office_support_receipts_address ON office_support_receipts(space_id,address_hash,submitted_at);

CREATE TRIGGER office_support_reply_bump AFTER INSERT ON office_support_events WHEN NEW.kind='reply' BEGIN
  UPDATE office_support_tickets SET updated_at=max(updated_at,NEW.created_at)
  WHERE space_id=NEW.space_id AND id=NEW.ticket_id;
END;

CREATE TRIGGER office_support_record_status AFTER UPDATE OF status ON office_support_tickets
WHEN NEW.status <> OLD.status BEGIN
  INSERT INTO office_support_events(space_id,ticket_id,kind,author,content,created_at)
  VALUES(NEW.space_id,NEW.id,'status',NEW.last_actor,NEW.status,NEW.updated_at);
END;

CREATE TRIGGER office_support_record_priority AFTER UPDATE OF priority ON office_support_tickets
WHEN NEW.priority <> OLD.priority BEGIN
  INSERT INTO office_support_events(space_id,ticket_id,kind,author,content,created_at)
  VALUES(NEW.space_id,NEW.id,'priority',NEW.last_actor,NEW.priority,NEW.updated_at);
END;

CREATE TRIGGER office_support_record_assignment AFTER UPDATE OF assignee_id ON office_support_tickets
WHEN NEW.assignee_id IS NOT OLD.assignee_id BEGIN
  INSERT INTO office_support_events(space_id,ticket_id,kind,author,content,created_at)
  VALUES(NEW.space_id,NEW.id,'assignee',NEW.last_actor,
    COALESCE(NULLIF((SELECT name FROM office_people WHERE id=NEW.assignee_id),''),'Unassigned'),NEW.updated_at);
END;
