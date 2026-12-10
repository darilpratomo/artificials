/**
 * Entry tickets for the Outsourcing Awards 2026 invitation (public/undangan, Indonesian).
 *
 * - A guest picks their name from the fixed guest list (public/undangan/tamu.json) before the
 *   invitation opens and gets that name's QR ticket: one ticket per name, the same on every
 *   device. VIP invitations get an attendance-only QR (no gender, no number). The older
 *   typed-name ticket (name + Pria/Wanita) still works for links sent before the list.
 * - The committee scans tickets at the door on /undangan/panitia/ with a bearer key.
 *   Each scanned guest gets a number in their own group (L or P). A man and a woman with
 *   the same number form a pair, so numbers are picked to complete pairs first, at random,
 *   and the pairing is never mentioned to guests.
 *
 * Only the typed name, the group and the event timestamps are stored: no IP, user agent,
 * account or cookie. The registration rate is limited in memory only.
 *
 * Secret (Cloudflare): UNDANGAN_ADMIN_KEY. Database: Cloudflare D1 binding UNDANGAN_DB,
 * schema in d1/undangan.sql.
 */
import type { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import TAMU from '../public/undangan/tamu.json';
import type { Ctx, Env } from './types';

export type Gender = 'L' | 'P';
export interface Guest {
  id: string;
  code: string;
  name: string;
  gender: Gender | null;
  vip_no: number | null;
  number: number | null;
  registered_at: string;
  checked_in_at: string | null;
}
export type CheckInWrite = 'ok' | 'taken' | 'already';
export interface UndanganStore {
  byCode(code: string): Promise<Guest | null>;
  byVip(no: number): Promise<Guest | null>;
  insert(row: Pick<Guest, 'code' | 'name' | 'gender' | 'vip_no'>): Promise<Guest>;
  /** Changes name or group of a guest who has not checked in yet; false if they have. */
  rename(code: string, patch: { name: string; gender: Gender }): Promise<boolean>;
  list(): Promise<Guest[]>;
  /** Marks the guest present with this number, unless already present or the number is taken. */
  checkIn(code: string, number: number | null, at: string): Promise<CheckInWrite>;
  undo(id: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export const UNDANGAN_ADMIN_PREFIX = '/api/undangan/admin';
const COLS = 'id,code,name,gender,vip_no,number,registered_at,checked_in_at';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = /^[A-Z2-9]{10}$/;

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
}

/** Accepts the raw code or the QR payload ("OA26-XXXXXXXXXX"). */
export function parseCode(raw: string) {
  const code = raw
    .trim()
    .toUpperCase()
    .replace(/^OA26-/, '');
  return CODE.test(code) ? code : null;
}

/**
 * Number for a newly present guest of group `g`. A number already held by the other group
 * but not by `g` completes a pair, so one of those is taken first (at random). Otherwise a
 * random number nobody holds is drawn from 1..range, where range covers everyone registered
 * in the larger group, so numbers stay small and every guest can still be paired.
 */
export function pickNumber(g: Gender, guests: Guest[], rand: () => number = Math.random) {
  const mine = new Set<number>();
  const other = new Set<number>();
  const registered = { L: 0, P: 0 };
  for (const x of guests) {
    if (!x.gender) continue;
    registered[x.gender]++;
    if (x.number != null) (x.gender === g ? mine : other).add(x.number);
  }
  const open = [...other].filter((n) => !mine.has(n)).sort((a, b) => a - b);
  if (open.length) return open[Math.floor(rand() * open.length)];
  const used = new Set([...mine, ...other]);
  const range = Math.max(registered.L, registered.P, used.size + 1);
  const free: number[] = [];
  for (let n = 1; n <= range; n++) if (!used.has(n)) free.push(n);
  return free[Math.floor(rand() * free.length)];
}

/** Fixed guest list (regular invitations): first name and group. */
export const GUEST_LIST: { n: string; g: Gender }[] = (TAMU as { n: string; g: string }[]).map(
  (x) => ({
    n: x.n,
    g: x.g === 'P' ? 'P' : 'L',
  }),
);
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
export const listed = (name: string) => GUEST_LIST.find((x) => norm(x.n) === norm(name)) ?? null;

/** Ticket code for a listed name: the same on every device, so each name has one QR. */
export async function listCode(name: string) {
  const data = new TextEncoder().encode(`oa26-tamu:${norm(name)}`);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(bytes.slice(0, 10), (b) => ALPHABET[b & 31]).join('');
}

/**
 * Ticket of a listed guest: their list ticket, else a ticket they typed themselves before the
 * list existed (same group, same name or the name followed by more words, if only one), else
 * a new list ticket. Two devices creating it at once end with the same row (code is unique).
 */
async function listTicket(store: UndanganStore, who: { n: string; g: Gender }, c?: Ctx) {
  const code = await listCode(who.n);
  const own = await store.byCode(code);
  if (own) return own;
  const n = norm(who.n);
  const typed = (await store.list()).filter(
    (x) =>
      x.vip_no == null &&
      x.gender === who.g &&
      (norm(x.name) === n || norm(x.name).startsWith(`${n} `)),
  );
  if (typed.length === 1) return typed[0];
  if (c) limited(c);
  try {
    return await store.insert({ code, name: who.n, gender: who.g, vip_no: null });
  } catch (e) {
    const again = await store.byCode(code);
    if (again) return again;
    throw e;
  }
}

const down = () =>
  new HTTPException(503, { message: 'Layanan tiket sedang bermasalah. Coba lagi.' });
async function q<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    throw down();
  }
}

/** Cloudflare D1 (free plan): binding UNDANGAN_DB, schema in d1/undangan.sql. */
export const d1Store = (d: D1Database): UndanganStore => {
  const one = (sql: string, ...args: unknown[]) =>
    q(() =>
      d
        .prepare(sql)
        .bind(...args)
        .first<Guest>(),
    );
  const run = (sql: string, ...args: unknown[]) =>
    q(() =>
      d
        .prepare(sql)
        .bind(...args)
        .run(),
    );
  return {
    byCode: (code) => one(`SELECT ${COLS} FROM undangan_guests WHERE code = ?`, code),
    byVip: (no) => one(`SELECT ${COLS} FROM undangan_guests WHERE vip_no = ?`, no),
    async insert(row) {
      const g: Guest = {
        ...row,
        id: crypto.randomUUID(),
        number: null,
        registered_at: new Date().toISOString(),
        checked_in_at: null,
      };
      await run(
        'INSERT INTO undangan_guests (id, code, name, gender, vip_no, registered_at) VALUES (?, ?, ?, ?, ?, ?)',
        g.id,
        g.code,
        g.name,
        g.gender,
        g.vip_no,
        g.registered_at,
      );
      return g;
    },
    async rename(code, patch) {
      const r = await run(
        'UPDATE undangan_guests SET name = ?, gender = ? WHERE code = ? AND checked_in_at IS NULL',
        patch.name,
        patch.gender,
        code,
      );
      return r.meta.changes > 0;
    },
    async list() {
      const r = await q(() =>
        d
          .prepare(`SELECT ${COLS} FROM undangan_guests ORDER BY registered_at LIMIT 5000`)
          .all<Guest>(),
      );
      return r.results;
    },
    async checkIn(code, number, at) {
      try {
        const r = await d
          .prepare(
            'UPDATE undangan_guests SET number = ?, checked_in_at = ? WHERE code = ? AND checked_in_at IS NULL',
          )
          .bind(number, at, code)
          .run();
        return r.meta.changes > 0 ? 'ok' : 'already';
      } catch (e) {
        if (/UNIQUE constraint failed/i.test(String((e as Error)?.message))) return 'taken';
        throw down();
      }
    },
    async undo(id) {
      await run('UPDATE undangan_guests SET number = NULL, checked_in_at = NULL WHERE id = ?', id);
    },
    async remove(id) {
      await run('DELETE FROM undangan_guests WHERE id = ?', id);
    },
  };
};

const dbStore = (env: Env) => {
  if (!env.UNDANGAN_DB) throw new HTTPException(503, { message: 'Layanan tiket belum disiapkan.' });
  return d1Store(env.UNDANGAN_DB);
};

let makeStore: (env: Env) => UndanganStore = dbStore;
/** Tests swap the database for an in-memory store. */
export function setUndanganStore(f: (env: Env) => UndanganStore) {
  makeStore = f;
}

// Per-isolate, in-memory only. Guests often share the office network, so the limit is loose.
const hits = new Map<string, number[]>();
export function resetUndanganRate() {
  hits.clear();
}
function allow(ip: string, now = Date.now(), limit = 150, windowMs = 10 * 60_000) {
  const recent = (hits.get(ip) ?? []).filter((x) => now - x < windowMs);
  if (recent.length >= limit) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const k of hits.keys()) if (k !== ip) hits.delete(k);
  return true;
}
function limited(c: Ctx) {
  if (!allow(c.req.header('cf-connecting-ip') || 'local'))
    throw new HTTPException(429, {
      message: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
    });
}

function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const name = z
  .string()
  .transform((s) => s.replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2).max(80));
const gender = z.enum(['L', 'P']);
const code = z
  .string()
  .max(40)
  .transform((s, ctx) => {
    const c = parseCode(s);
    if (!c) ctx.addIssue({ code: 'custom', message: 'Kode tiket tidak dikenali.' });
    return c ?? '';
  });

/** What a guest's own page may know about their ticket. */
const ticket = (g: Guest) => ({
  code: g.code,
  name: g.name,
  gender: g.gender,
  vip: g.vip_no != null,
  checkedIn: !!g.checked_in_at,
  number: g.number,
});

async function checkIn(store: UndanganStore, c: string) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const guest = await store.byCode(c);
    if (!guest) throw new HTTPException(404, { message: 'Tiket tidak terdaftar.' });
    if (guest.checked_in_at) return { guest, already: true };
    const number = guest.gender ? pickNumber(guest.gender, await store.list()) : null;
    const at = new Date().toISOString();
    const r = await store.checkIn(c, number, at);
    if (r === 'ok') return { guest: { ...guest, number, checked_in_at: at }, already: false };
    // 'taken': another door device took that number a moment ago; 'already': scanned twice.
  }
  throw new HTTPException(503, { message: 'Sedang ramai. Scan sekali lagi.' });
}

export function registerUndanganRoutes(app: Hono<{ Bindings: Env }>) {
  // Guest ticket: create, or fix the name/group before check-in by sending the same code.
  app.post('/api/undangan/tiket', async (c) => {
    const input = z
      .object({ name, gender, code: z.string().max(40).optional() })
      .parse(await c.req.json());
    const store = makeStore(c.env);
    const prev = input.code ? parseCode(input.code) : null;
    if (prev) {
      const g = await store.byCode(prev);
      if (g && g.vip_no == null) {
        if (g.checked_in_at)
          throw new HTTPException(409, {
            message: 'Tiket ini sudah dipakai check-in dan tidak bisa diubah.',
          });
        if (g.name !== input.name || g.gender !== input.gender) {
          limited(c);
          await store.rename(prev, { name: input.name, gender: input.gender });
        }
        return c.json(ticket({ ...g, name: input.name, gender: input.gender }));
      }
    }
    limited(c);
    const g = await store.insert({
      code: newCode(),
      name: input.name,
      gender: input.gender,
      vip_no: null,
    });
    return c.json(ticket(g));
  });

  // Listed guest: picks a name on the invitation cover; one ticket per name.
  app.post('/api/undangan/tamu', async (c) => {
    const input = z.object({ name: z.string().max(80) }).parse(await c.req.json());
    const who = listed(input.name);
    if (!who) throw new HTTPException(404, { message: 'Nama tidak ada di daftar undangan.' });
    return c.json(ticket(await listTicket(makeStore(c.env), who, c)));
  });

  // VIP invitations carry their number and name in the link; one attendance ticket each.
  app.post('/api/undangan/vip', async (c) => {
    const input = z
      .object({ no: z.number().int().min(1).max(999), name })
      .parse(await c.req.json());
    const store = makeStore(c.env);
    const found = await store.byVip(input.no);
    if (found) return c.json(ticket(found));
    limited(c);
    try {
      return c.json(
        ticket(
          await store.insert({ code: newCode(), name: input.name, gender: null, vip_no: input.no }),
        ),
      );
    } catch (e) {
      // Two tabs opened the same VIP link at once: return the ticket the other one made.
      const again = await store.byVip(input.no);
      if (again) return c.json(ticket(again));
      throw e;
    }
  });

  app.get('/api/undangan/tiket/:code', async (c) => {
    const k = parseCode(c.req.param('code'));
    const g = k ? await makeStore(c.env).byCode(k) : null;
    if (!g) throw new HTTPException(404, { message: 'Tiket tidak terdaftar.' });
    return c.json(ticket(g));
  });

  const guard = async (c: Ctx, next: () => Promise<void>) => {
    const key = c.env.UNDANGAN_ADMIN_KEY;
    if (!key) throw new HTTPException(503, { message: 'Kunci panitia belum diatur.' });
    const auth = c.req.header('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token || !sameSecret(token, key))
      throw new HTTPException(401, { message: 'Kunci panitia salah.' });
    await next();
  };
  app.use(UNDANGAN_ADMIN_PREFIX, guard);
  app.use(`${UNDANGAN_ADMIN_PREFIX}/*`, guard);

  app.get(UNDANGAN_ADMIN_PREFIX, async (c) => c.json({ guests: await makeStore(c.env).list() }));

  app.post(`${UNDANGAN_ADMIN_PREFIX}/checkin`, async (c) => {
    const input = z.object({ code }).parse(await c.req.json());
    return c.json(await checkIn(makeStore(c.env), input.code));
  });

  // A listed guest who never opened the invitation: check in by name at the desk.
  app.post(`${UNDANGAN_ADMIN_PREFIX}/tamu`, async (c) => {
    const input = z.object({ name: z.string().max(80) }).parse(await c.req.json());
    const who = listed(input.name);
    if (!who) throw new HTTPException(404, { message: 'Nama tidak ada di daftar undangan.' });
    const store = makeStore(c.env);
    return c.json(await checkIn(store, (await listTicket(store, who)).code));
  });

  // A guest without a ticket at the door: register and check in at once.
  app.post(`${UNDANGAN_ADMIN_PREFIX}/walkin`, async (c) => {
    const input = z.object({ name, gender }).parse(await c.req.json());
    const store = makeStore(c.env);
    const g = await store.insert({
      code: newCode(),
      name: input.name,
      gender: input.gender,
      vip_no: null,
    });
    return c.json(await checkIn(store, g.code));
  });

  app.post(`${UNDANGAN_ADMIN_PREFIX}/undo`, async (c) => {
    const { id } = z.object({ id: z.uuid() }).parse(await c.req.json());
    await makeStore(c.env).undo(id);
    return c.json({ ok: true });
  });

  app.delete(`${UNDANGAN_ADMIN_PREFIX}/:id`, async (c) => {
    const id = z.uuid().parse(c.req.param('id'));
    await makeStore(c.env).remove(id);
    return c.json({ ok: true });
  });
}
