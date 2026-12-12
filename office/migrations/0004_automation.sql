CREATE TABLE IF NOT EXISTS office_form_responses (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  form_id TEXT NOT NULL REFERENCES office_items(id) ON DELETE CASCADE,
  submitted_by TEXT NOT NULL,
  request_key TEXT NOT NULL,
  answers TEXT NOT NULL,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (space_id, form_id, submitted_by, request_key)
);
CREATE INDEX IF NOT EXISTS office_form_response_lookup
  ON office_form_responses(space_id, form_id, submitted_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS office_workflow_runs (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL REFERENCES office_items(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  trigger_kind TEXT NOT NULL,
  created_item_id TEXT NOT NULL,
  created_kind TEXT NOT NULL,
  created_title TEXT NOT NULL,
  started_by TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (space_id, workflow_id, request_key)
);
CREATE INDEX IF NOT EXISTS office_workflow_run_lookup
  ON office_workflow_runs(space_id, started_at DESC, id DESC);
