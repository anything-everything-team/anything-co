CREATE TABLE inquiries (
  id TEXT PRIMARY KEY,
  shop TEXT NOT NULL REFERENCES shops(slug) ON DELETE CASCADE,
  item TEXT NOT NULL,
  contact TEXT NOT NULL,
  message TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'New' CHECK(state IN ('New','In progress','Complete')),
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX inquiries_shop ON inquiries(shop, submitted_at);
