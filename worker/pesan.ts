/**
 * artificials.net/pesan: anonymous "secret messages" for the owner's office event
 * (Indonesian). Attendees send "to whom" + a message from their phone; the event
 * operator's local console (http://127.0.0.1:5199) reads them with a bearer key,
 * approves each one and shows it on the projector.
 *
 * Privacy: only the recipient and the message are stored. No IP, user agent,
 * account or cookie is saved; the send rate is limited in memory only.
 *
 * Secrets (Cloudflare): PESAN_OPERATOR_KEY for the operator API; until it is set the
 * committee key UNDANGAN_ADMIN_KEY is accepted instead. Optionally PESAN_OPERATOR_ORIGINS,
 * a comma-separated list of extra console origins.
 * Database: the event's Cloudflare D1 database (binding UNDANGAN_DB); the tables in
 * d1/pesan.sql are created on first use. Without D1 it falls back to Supabase
 * (supabase/012_secret_messages.sql).
 */
import type { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { captcha, db } from './auth';
import type { Ctx, Env } from './types';
import { pesanPage, pesanWallPage } from './pesan-page';

export type MessageStatus = 'pending' | 'approved' | 'rejected' | 'shown';
export interface SecretMessage {
  id: string;
  to_name: string;
  body: string;
  status: MessageStatus;
  created_at: string;
}
export interface PesanStore {
  isOpen(): Promise<boolean>;
  setOpen(open: boolean): Promise<void>;
  insert(row: { to_name: string; body: string }): Promise<void>;
  list(): Promise<SecretMessage[]>;
  patch(
    id: string,
    patch: Partial<Pick<SecretMessage, 'status' | 'to_name' | 'body'>>,
  ): Promise<void>;
}

export const PESAN_LIMITS = { to: 60, body: 280 } as const;
const LOCAL_CONSOLE = ['http://127.0.0.1:5199', 'http://localhost:5199'];
export const PESAN_ADMIN_PREFIX = '/api/pesan/admin';

function fail(error: { message: string } | null) {
  if (error)
    throw new HTTPException(503, { message: 'Layanan pesan sedang bermasalah. Coba lagi.' });
}

export const supabaseStore = (env: Env): PesanStore => {
  const client = () => db(env);
  return {
    async isOpen() {
      const { data, error } = await client()
        .from('secret_message_session')
        .select('open')
        .eq('id', 1)
        .maybeSingle();
      fail(error);
      return !!data?.open;
    },
    async setOpen(open) {
      const { error } = await client()
        .from('secret_message_session')
        .upsert({ id: 1, open, updated_at: new Date().toISOString() });
      fail(error);
    },
    async insert(row) {
      const { error } = await client().from('secret_messages').insert(row);
      fail(error);
    },
    async list() {
      const { data, error } = await client()
        .from('secret_messages')
        .select('id,to_name,body,status,created_at')
        .order('created_at', { ascending: true })
        .limit(1000);
      fail(error);
      return (data ?? []) as SecretMessage[];
    },
    async patch(id, patch) {
      const { error } = await client().from('secret_messages').update(patch).eq('id', id);
      fail(error);
    },
  };
};

const D1_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS secret_messages (
    id TEXT PRIMARY KEY,
    to_name TEXT NOT NULL CHECK (length(to_name) BETWEEN 1 AND 60),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 280),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'shown')),
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS secret_messages_created_idx ON secret_messages (created_at)',
  `CREATE TABLE IF NOT EXISTS secret_message_session (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    open INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
];
const ready = new WeakMap<D1Database, Promise<unknown>>();

/** Cloudflare D1 (free plan), same database as the invitation tickets. */
export const d1PesanStore = (d: D1Database): PesanStore => {
  const q = async <T>(f: () => Promise<T>) => {
    try {
      let p = ready.get(d);
      if (!p) {
        p = d.batch(D1_SCHEMA.map((sql) => d.prepare(sql)));
        ready.set(d, p);
        p.catch(() => ready.delete(d));
      }
      await p;
      return await f();
    } catch {
      throw new HTTPException(503, { message: 'Layanan pesan sedang bermasalah. Coba lagi.' });
    }
  };
  return {
    async isOpen() {
      const r = await q(() =>
        d.prepare('SELECT open FROM secret_message_session WHERE id = 1').first<{ open: number }>(),
      );
      return !!r?.open;
    },
    async setOpen(open) {
      await q(() =>
        d
          .prepare(
            'INSERT INTO secret_message_session (id, open, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET open = excluded.open, updated_at = excluded.updated_at',
          )
          .bind(open ? 1 : 0, new Date().toISOString())
          .run(),
      );
    },
    async insert(row) {
      await q(() =>
        d
          .prepare(
            'INSERT INTO secret_messages (id, to_name, body, status, created_at) VALUES (?, ?, ?, ?, ?)',
          )
          .bind(crypto.randomUUID(), row.to_name, row.body, 'pending', new Date().toISOString())
          .run(),
      );
    },
    async list() {
      const r = await q(() =>
        d
          .prepare(
            'SELECT id, to_name, body, status, created_at FROM secret_messages ORDER BY created_at LIMIT 1000',
          )
          .all<SecretMessage>(),
      );
      return r.results;
    },
    async patch(id, patch) {
      const cols = (['status', 'to_name', 'body'] as const).filter((k) => patch[k] !== undefined);
      if (!cols.length) return;
      await q(() =>
        d
          .prepare(
            `UPDATE secret_messages SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
          )
          .bind(...cols.map((k) => patch[k]), id)
          .run(),
      );
    },
  };
};

const defaultStore = (env: Env): PesanStore =>
  env.UNDANGAN_DB ? d1PesanStore(env.UNDANGAN_DB) : supabaseStore(env);
let makeStore: (env: Env) => PesanStore = defaultStore;
/** Tests swap the database for an in-memory store. */
export function setPesanStore(f: (env: Env) => PesanStore) {
  makeStore = f;
}

// Per-isolate, in-memory only: nothing about senders is written anywhere.
const hits = new Map<string, number[]>();
export function resetPesanRate() {
  hits.clear();
}
export function allowSend(ip: string, now = Date.now(), limit = 30, windowMs = 10 * 60_000) {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const k of hits.keys()) if (k !== ip) hits.delete(k);
  return true;
}

export function consoleOrigins(env: Env) {
  const extra = (env.PESAN_OPERATOR_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...LOCAL_CONSOLE, ...extra];
}

function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const text = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(max));
const multiline = (max: number) =>
  z
    .string()
    .transform((s) =>
      s
        .replace(/\r\n?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    )
    .pipe(z.string().min(1).max(max));

const sendSchema = z.object({
  to: text(PESAN_LIMITS.to),
  body: multiline(PESAN_LIMITS.body),
  captcha: z.string().max(4096).default(''),
});
const patchSchema = z
  .object({
    status: z.enum(['pending', 'approved', 'rejected', 'shown']).optional(),
    to_name: text(PESAN_LIMITS.to).optional(),
    body: multiline(PESAN_LIMITS.body).optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0);

const PUBLIC_CACHE_SECONDS = 15;
export interface PublicMessage {
  to: string;
  body: string;
  at: string;
}
/**
 * Messages the organisers placed at a fixed spot on the wall (1 = first), by message id.
 * The spot holds however many messages arrive later; only approved messages are placed.
 */
export const WALL_PINS: Readonly<Record<string, number>> = {
  'fd8184f8-7916-4b1a-87f2-7df692993b2b': 10,
};
/** Only approved messages, newest first (pinned ones at their spot), without ids or status. */
export function publicMessages(
  rows: SecretMessage[],
  pins: Readonly<Record<string, number>> = WALL_PINS,
): PublicMessage[] {
  const approved = rows
    .filter((m) => m.status === 'approved' || m.status === 'shown')
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  const pinned = approved
    .filter((m) => pins[m.id] !== undefined)
    .sort((a, b) => pins[a.id]! - pins[b.id]!);
  const list = approved.filter((m) => pins[m.id] === undefined);
  for (const m of pinned) list.splice(Math.min(pins[m.id]! - 1, list.length), 0, m);
  return list.map((m) => ({ to: m.to_name, body: m.body, at: m.created_at }));
}

function cors(c: Ctx) {
  const origin = c.req.header('origin') || '';
  if (!consoleOrigins(c.env).includes(origin)) return;
  c.header('Access-Control-Allow-Origin', origin);
  c.header('Vary', 'Origin');
  c.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  c.header('Access-Control-Max-Age', '600');
}

export function registerPesanRoutes(app: Hono<{ Bindings: Env }>) {
  app.get('/pesan', (c) => {
    c.header('X-Robots-Tag', 'noindex, nofollow');
    const nonce = crypto.randomUUID().replace(/-/g, '');
    c.header(
      'Content-Security-Policy',
      [
        "default-src 'none'",
        `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
        `style-src 'nonce-${nonce}'`,
        'frame-src https://challenges.cloudflare.com',
        "connect-src 'self'",
        "img-src 'self' data:",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
    return c.html(pesanPage({ siteKey: c.env.TURNSTILE_SITE_KEY || '', nonce }));
  });

  app.get('/api/pesan/status', async (c) => c.json({ open: await makeStore(c.env).isOpen() }));

  // Public wall: every message the operator approved, newest first. Pending and
  // rejected messages never leave the operator API.
  app.get('/pesan/semua', (c) => {
    c.header('X-Robots-Tag', 'noindex, nofollow');
    const nonce = crypto.randomUUID().replace(/-/g, '');
    c.header(
      'Content-Security-Policy',
      [
        "default-src 'none'",
        `script-src 'nonce-${nonce}'`,
        `style-src 'nonce-${nonce}'`,
        "connect-src 'self'",
        "img-src 'self' data:",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
    return c.html(pesanWallPage({ nonce }));
  });

  app.get('/api/pesan/publik', async (c) => {
    // Many screens may poll this page: answer from the edge cache for a few seconds so
    // the database is read at most a few times a minute.
    const cache =
      typeof caches !== 'undefined' ? (caches as unknown as { default: Cache }).default : null;
    const key = new Request(new URL('/api/pesan/publik', c.req.url).toString());
    const hit = cache ? await cache.match(key).catch(() => undefined) : undefined;
    if (hit) return new Response(hit.body, hit);
    const messages = publicMessages(await makeStore(c.env).list());
    const res = c.json({ messages });
    if (cache) {
      const copy = new Response(res.clone().body, res);
      copy.headers.set('Cache-Control', `public, max-age=${PUBLIC_CACHE_SECONDS}`);
      const put = cache.put(key, copy).catch(() => {});
      try {
        c.executionCtx.waitUntil(put);
      } catch {
        await put;
      }
    }
    return res;
  });

  app.post('/api/pesan', async (c) => {
    const input = sendSchema.parse(await c.req.json());
    const store = makeStore(c.env);
    if (!(await store.isOpen()))
      throw new HTTPException(403, {
        message: 'Sesi pesan rahasia belum dibuka atau sudah ditutup.',
      });
    if (!allowSend(c.req.header('cf-connecting-ip') || 'local'))
      throw new HTTPException(429, {
        message: 'Terlalu banyak pesan. Tunggu sebentar lalu coba lagi.',
      });
    // Turnstile only once it is configured; until then the open/close switch, the rate
    // limit and the operator's approval of every message keep spam off the screen.
    if (c.env.TURNSTILE_SECRET_KEY && c.env.TURNSTILE_SITE_KEY) await captcha(c, input.captcha);
    await store.insert({ to_name: input.to, body: input.body });
    return c.json({ ok: true });
  });

  const guard = async (c: Ctx, next: () => Promise<void>) => {
    cors(c);
    if (c.req.method === 'OPTIONS') return c.body(null, 204);
    const own = (c.env.PESAN_OPERATOR_KEY || '').trim();
    const key = own || (c.env.UNDANGAN_ADMIN_KEY || '').trim();
    if (!key) throw new HTTPException(503, { message: 'Operator key is not configured.' });
    const auth = c.req.header('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token || !sameSecret(token, key))
      throw new HTTPException(401, {
        message: own
          ? 'Kunci operator salah.'
          : 'Kunci operator salah. Server belum memakai PESAN_OPERATOR_KEY: cek di Cloudflare (Variables and Secrets) bahwa secret itu ada di worker artificials dan sudah di-Deploy.',
      });
    await next();
  };
  app.use(PESAN_ADMIN_PREFIX, guard);
  app.use(`${PESAN_ADMIN_PREFIX}/*`, guard);

  app.get(PESAN_ADMIN_PREFIX, async (c) => {
    const store = makeStore(c.env);
    const [messages, open] = await Promise.all([store.list(), store.isOpen()]);
    return c.json({ messages, open });
  });

  app.post(`${PESAN_ADMIN_PREFIX}/session`, async (c) => {
    const { open } = z.object({ open: z.boolean() }).parse(await c.req.json());
    await makeStore(c.env).setOpen(open);
    return c.json({ open });
  });

  app.patch(`${PESAN_ADMIN_PREFIX}/:id`, async (c) => {
    const id = z.uuid().parse(c.req.param('id'));
    const patch = patchSchema.parse(await c.req.json());
    await makeStore(c.env).patch(id, patch);
    return c.json({ ok: true });
  });
}
