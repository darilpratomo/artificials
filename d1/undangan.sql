-- Entry tickets for the Outsourcing Awards 2026 invitation (public/undangan, worker/undangan.ts).
-- Cloudflare D1 database bound as UNDANGAN_DB. Apply once:
--   npx wrangler d1 execute artificials-undangan --remote --file d1/undangan.sql
-- Stored: the name a guest typed, their group (L/P, none for VIPs), the VIP invitation
-- number, the number given at the door and two timestamps. No IP, user agent or cookie.
CREATE TABLE IF NOT EXISTS undangan_guests (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 10),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  gender TEXT CHECK (gender IN ('L', 'P')),
  vip_no INTEGER UNIQUE CHECK (vip_no BETWEEN 1 AND 999),
  number INTEGER CHECK (number > 0),
  registered_at TEXT NOT NULL,
  checked_in_at TEXT,
  -- Guests have a group; VIP invitations have a VIP number instead, and no door number.
  CHECK ((gender IS NULL) <> (vip_no IS NULL)),
  CHECK (number IS NULL OR gender IS NOT NULL)
);
-- One person per number in each group: a man and a woman with the same number are a pair.
CREATE UNIQUE INDEX IF NOT EXISTS undangan_guests_number_idx
  ON undangan_guests (gender, number) WHERE number IS NOT NULL;
CREATE INDEX IF NOT EXISTS undangan_guests_registered_idx ON undangan_guests (registered_at);
