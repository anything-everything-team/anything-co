CREATE TABLE dashboard_profiles (subject TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL);
CREATE TABLE office_tickets (hash TEXT PRIMARY KEY, subject TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX office_tickets_expiry ON office_tickets(expires);
