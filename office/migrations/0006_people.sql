CREATE TABLE office_leave_requests (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES office_spaces(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES office_people(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL CHECK(end_date >= start_date),
  category TEXT NOT NULL CHECK(category IN ('Vacation','Personal','Other')),
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined','cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX office_leave_by_member ON office_leave_requests(space_id,person_id,created_at DESC);
CREATE INDEX office_leave_by_status ON office_leave_requests(space_id,status,start_date);
