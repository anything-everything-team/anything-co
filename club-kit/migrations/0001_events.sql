CREATE TABLE events (id TEXT PRIMARY KEY, owner_hash TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('shifts','checkin','appointments')), created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE slots (event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE, id TEXT NOT NULL, label TEXT NOT NULL, time TEXT NOT NULL, capacity INTEGER NOT NULL, PRIMARY KEY(event_id,id));
CREATE TABLE bookings (event_id TEXT NOT NULL, slot TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(event_id,id), FOREIGN KEY(event_id,slot) REFERENCES slots(event_id,id) ON DELETE CASCADE);
CREATE INDEX booking_slot ON bookings(event_id,slot);
