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
  updated_at TEXT,
  doctor_cleared_at TEXT,         -- server time the person confirmed a doctor checked their leg numbness or weakness
  doctor_cleared_at_client TEXT   -- browser time of the tick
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

-- Doctor-check return path (R11, R12): the person re-passed R1-R10 and confirmed the statement.
-- Written by the site's tick and by the voice agent's log_doctor_ok tool.
CREATE TABLE IF NOT EXISTS doctor_clearances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  statement TEXT NOT NULL,
  source TEXT NOT NULL,          -- site | voice_agent
  cleared_at TEXT NOT NULL,
  cleared_at_client TEXT
);
CREATE INDEX IF NOT EXISTS doctor_clearances_email ON doctor_clearances (email);
