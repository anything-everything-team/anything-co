CREATE TABLE rsvp_events (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, start TEXT NOT NULL, capacity INTEGER NOT NULL);
CREATE TABLE rsvp_replies (
  event TEXT NOT NULL REFERENCES rsvp_events(id) ON DELETE CASCADE,
  guest TEXT NOT NULL,
  name TEXT NOT NULL,
  attending INTEGER NOT NULL CHECK(attending IN (0,1)),
  PRIMARY KEY(event,guest)
);
