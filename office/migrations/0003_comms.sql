CREATE TABLE office_comms_channels (
  space TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  label TEXT NOT NULL COLLATE NOCASE,
  purpose TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (space, id),
  UNIQUE (space, label)
);

CREATE TABLE office_comms_messages (
  space TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  number INTEGER NOT NULL,
  author TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  edited_at TEXT,
  removed INTEGER NOT NULL DEFAULT 0 CHECK (removed IN (0,1)),
  PRIMARY KEY (space, channel, number),
  FOREIGN KEY (space, channel) REFERENCES office_comms_channels(space,id) ON DELETE CASCADE
);
CREATE TRIGGER office_comms_trim_messages AFTER INSERT ON office_comms_messages
BEGIN
  DELETE FROM office_comms_messages
  WHERE space=NEW.space AND channel=NEW.channel AND number<=NEW.number-500;
END;

CREATE TABLE office_comms_meetings (
  space TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  agenda TEXT NOT NULL DEFAULT '',
  starts_at INTEGER NOT NULL,
  duration INTEGER NOT NULL,
  host TEXT NOT NULL,
  host_name TEXT NOT NULL,
  ended INTEGER NOT NULL DEFAULT 0 CHECK (ended IN (0,1)),
  PRIMARY KEY (space,id)
);
CREATE INDEX office_comms_meeting_start ON office_comms_meetings(space,starts_at);

CREATE TABLE office_comms_participants (
  space TEXT NOT NULL,
  meeting TEXT NOT NULL,
  client TEXT NOT NULL,
  person TEXT NOT NULL,
  name TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (space,meeting,client),
  FOREIGN KEY (space,meeting) REFERENCES office_comms_meetings(space,id) ON DELETE CASCADE
);

CREATE TABLE office_comms_signals (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  space TEXT NOT NULL,
  meeting TEXT NOT NULL,
  sender TEXT NOT NULL,
  recipient TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('offer','answer','candidate')),
  payload TEXT NOT NULL,
  created INTEGER NOT NULL,
  FOREIGN KEY (space,meeting,sender) REFERENCES office_comms_participants(space,meeting,client) ON DELETE CASCADE,
  FOREIGN KEY (space,meeting,recipient) REFERENCES office_comms_participants(space,meeting,client) ON DELETE CASCADE
);
CREATE INDEX office_comms_signal_recipient ON office_comms_signals(space,meeting,recipient,number);
