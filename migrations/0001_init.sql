-- Quiz leads. Answers include health information: access is limited to the brand's own systems,
-- and leads can be deleted on request (privacy policy, Washington MHMDA).
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,          -- A, B, C, D or MIXED
  add_on TEXT,                 -- e.g. C2_seated_slider
  answers TEXT NOT NULL,
  utm TEXT,
  consent_health_data INTEGER NOT NULL DEFAULT 0,
  consent_text_version TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

-- Red-flag stops never create a lead row: no email is asked for on a stop.

-- Anonymous funnel events (no email, no answers) for the daily briefing.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  props TEXT,
  utm TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_name_time ON events (name, created_at);
