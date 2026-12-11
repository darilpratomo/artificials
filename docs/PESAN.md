# Event pages: /awards, /pesan and /undangan

Pages for the owner's office event (Indonesian), separate from the AI directory.

- `/awards/` is the built projector app (source lives outside this repository). It is static: winners' names and photos entered in its operator panel stay in that browser's IndexedDB and are never uploaded. `screen.html?demo` plays the show with sample data. The onnxruntime `.wasm` file is left out on purpose: the background-removal library loads its own copy from its CDN.
- `/pesan` lets attendees send an anonymous message (to whom + message). Only those two fields are stored; no IP, user agent or cookie. See `worker/pesan.ts`.
- `/pesan/semua` is the public wall: every message the operator approved (status `approved` or `shown`), newest first, with a search box, refreshed every 20 s. It reads `GET /api/pesan/publik`, which never returns pending or rejected messages and is cached at the edge for 15 s so many screens do not hit D1.

Setup for `/pesan`:

- Storage is the event's D1 database (binding `UNDANGAN_DB`, already set up for `/undangan`). The Worker creates the two tables in `d1/pesan.sql` on first use, so there is nothing to run. Without D1 it falls back to Supabase (`supabase/012_secret_messages.sql`).
- Operator key: set `PESAN_OPERATOR_KEY` (`npx wrangler secret put PESAN_OPERATOR_KEY --env production`, or Cloudflare dashboard → Worker → Settings → Variables and Secrets). Until it is set, the committee key `UNDANGAN_ADMIN_KEY` is accepted instead. Paste the key in the projector app: tab Pesan Rahasia or Pengaturan → Kunci operator.
- Spam: sending is only possible while the operator has opened the session, each sender is rate-limited in memory, and nothing reaches the screen without the operator's approval. Turnstile is checked only when both `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set.
- Optional: `PESAN_OPERATOR_ORIGINS` (comma-separated) if the console runs somewhere other than `http://127.0.0.1:5199` or `https://artificials.net/awards/`.

## /undangan entry tickets

`/undangan/` is the static invitation (`public/undangan`). Guests type their name and pick Pria or Wanita to get a QR ticket; VIP links get an attendance-only QR. The committee scans tickets at the door on `/undangan/panitia/` (camera, manual code or walk-in). Each scanned guest gets a number in their own group, and a man and a woman with the same number are a pair: numbers that complete a pair are given first, at random, so pairs never depend on arrival order. Guests see their number on their invitation; the pairing itself is only shown on the committee page. Only the typed name, the group, the VIP number, the door number and two timestamps are stored. See `worker/undangan.ts`.

Setup (once, Cloudflare Free):

1. `npx wrangler d1 create artificials-undangan`, then put its `database_id` in the `UNDANGAN_DB` binding in `wrangler.jsonc` (top level and `env.production`).
2. `npx wrangler d1 execute artificials-undangan --remote --file d1/undangan.sql`
3. `npx wrangler secret put UNDANGAN_ADMIN_KEY --env production` (a long random string), and give it to the committee for `/undangan/panitia/`.

Until then ticket requests answer 503. `GET /api/undangan/tiket/AAAAAAAAAA` answers 404 once the database is ready.
