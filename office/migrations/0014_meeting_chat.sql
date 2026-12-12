CREATE TABLE office_meeting_chat (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id TEXT NOT NULL,
  meeting_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  client_id TEXT NOT NULL,
  body TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  UNIQUE (space_id, meeting_id, author_id, client_id),
  FOREIGN KEY (space_id, meeting_id) REFERENCES office_comms_meetings(space,id) ON DELETE CASCADE
);

CREATE INDEX office_meeting_chat_latest ON office_meeting_chat(space_id, meeting_id, number);

CREATE TRIGGER office_meeting_chat_trim AFTER INSERT ON office_meeting_chat
BEGIN
  DELETE FROM office_meeting_chat
  WHERE space_id=NEW.space_id AND meeting_id=NEW.meeting_id AND number < COALESCE((
    SELECT number FROM office_meeting_chat WHERE space_id=NEW.space_id AND meeting_id=NEW.meeting_id
    ORDER BY number DESC LIMIT 1 OFFSET 499
  ),0);
END;
