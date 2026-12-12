CREATE TABLE office_comms_meeting_notes (
  space TEXT NOT NULL,
  meeting TEXT NOT NULL,
  notes TEXT NOT NULL,
  actions TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (space,meeting),
  FOREIGN KEY (space,meeting) REFERENCES office_comms_meetings(space,id) ON DELETE CASCADE
);
