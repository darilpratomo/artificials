# Event pages: /awards, /pesan and /undangan

Pages for the owner's office event (Indonesian), separate from the AI directory.

- `/awards/` is the built projector app (source lives outside this repository). It is static: winners' names and photos entered in its operator panel stay in that browser's IndexedDB and are never uploaded. `screen.html?demo` plays the show with sample data. The onnxruntime `.wasm` file is left out on purpose: the background-removal library loads its own copy from its CDN.
- `/pesan` lets attendees send an anonymous message (to whom + message). Only those two fields are stored; no IP, user agent or cookie. See `worker/pesan.ts`.

Setup for `/pesan` (once):

1. Run `supabase/012_secret_messages.sql` in the Supabase SQL editor.
2. Set the operator key: `npx wrangler secret put PESAN_OPERATOR_KEY --env production` (a long random string). Paste the same key in the projector app: Pengaturan → Kunci operator.
3. Optional: `PESAN_OPERATOR_ORIGINS` (comma-separated) if the console runs somewhere other than `http://127.0.0.1:5199`.

Until then the page shows "Sesi pesan belum dibuka" and the operator API answers 503.

## /undangan entry tickets

`/undangan/` is the static invitation (`public/undangan`). Guests type their name and pick Pria or Wanita to get a QR ticket; VIP links get an attendance-only QR. The committee scans tickets at the door on `/undangan/panitia/` (camera, manual code or walk-in). Each scanned guest gets a number in their own group, and a man and a woman with the same number are a pair: numbers that complete a pair are given first, at random, so pairs never depend on arrival order. Guests see their number on their invitation; the pairing itself is only shown on the committee page. Only the typed name, the group, the VIP number, the door number and two timestamps are stored. See `worker/undangan.ts`.

Setup (once, Cloudflare Free):

1. `npx wrangler d1 create artificials-undangan`, then put its `database_id` in the `UNDANGAN_DB` binding in `wrangler.jsonc` (top level and `env.production`).
2. `npx wrangler d1 execute artificials-undangan --remote --file d1/undangan.sql`
3. `npx wrangler secret put UNDANGAN_ADMIN_KEY --env production` (a long random string), and give it to the committee for `/undangan/panitia/`.

Until then ticket requests answer 503. `GET /api/undangan/tiket/AAAAAAAAAA` answers 404 once the database is ready.
