-- Checkout (Stripe). One row per Checkout Session. No card data is stored here, only Stripe ids.
CREATE TABLE IF NOT EXISTS orders (
  session_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  bump INTEGER NOT NULL DEFAULT 0,
  safety_tick_at TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  customer TEXT,
  payment_intent TEXT,
  payment_method TEXT,
  amount_total INTEGER,
  paid_at TEXT,
  offer_step TEXT,
  rebuild TEXT,
  rebuild_schedule TEXT,
  club TEXT,
  club_subscription TEXT,
  club_included_until TEXT,
  day1_flareups INTEGER,
  day1_at TEXT,
  reminder_time TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_email ON orders (email);
CREATE INDEX IF NOT EXISTS orders_club_sub ON orders (club_subscription);

-- Rebuild price arm, sticky per email (same price everywhere: upsell page, emails, voice agent).
CREATE TABLE IF NOT EXISTS offer_arms (
  email TEXT PRIMARY KEY,
  arm TEXT NOT NULL,
  assigned_at TEXT NOT NULL
);
