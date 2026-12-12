ALTER TABLE links ADD COLUMN expires_at INTEGER;
ALTER TABLE links ADD COLUMN delete_token_hash TEXT;
ALTER TABLE links ADD COLUMN opens INTEGER NOT NULL DEFAULT 0;

-- Earlier random links have no recorded owner. Give them a full guest lifetime at rollout.
UPDATE links
SET expires_at = (CAST(strftime('%s', 'now') AS INTEGER) + 259200) * 1000
WHERE owner_id IS NULL;

CREATE INDEX links_by_expiry ON links (expires_at);
CREATE INDEX links_by_owner ON links (owner_id, created_at DESC, slug DESC);

CREATE TABLE retired_slugs (
    slug TEXT PRIMARY KEY
);

-- Reserve retired endings so that old copies can never redirect somewhere new.
CREATE TRIGGER retire_short_link AFTER DELETE ON links
BEGIN
    INSERT INTO retired_slugs (slug) VALUES (OLD.slug) ON CONFLICT (slug) DO NOTHING;
END;

ALTER TABLE notes ADD COLUMN reads_left INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notes ADD COLUMN delete_token_hash TEXT;
