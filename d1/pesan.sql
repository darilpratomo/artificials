-- Secret messages for the owner's office event (artificials.net/pesan, worker/pesan.ts).
-- Same Cloudflare D1 database as the invitation tickets (binding UNDANGAN_DB).
-- The Worker creates these tables on first use; this file documents the schema and can
-- also be applied by hand:
--   npx wrangler d1 execute artificials-undangan --remote --file d1/pesan.sql
-- Only the recipient and the message are stored: no IP, user agent, account or cookie.
CREATE TABLE IF NOT EXISTS secret_messages (
  id TEXT PRIMARY KEY,
  to_name TEXT NOT NULL CHECK (length(to_name) BETWEEN 1 AND 60),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 280),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'shown')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS secret_messages_created_idx ON secret_messages (created_at);
CREATE TABLE IF NOT EXISTS secret_message_session (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  open INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
