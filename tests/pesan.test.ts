import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../worker/index';
import {
  publicMessages,
  resetPesanRate,
  WALL_PINS,
  setPesanStore,
  type PesanStore,
  type SecretMessage,
} from '../worker/pesan';
import type { Env } from '../worker/types';

const KEY = 'k'.repeat(40);
const env = {
  APP_URL: 'https://artificials.net',
  ENVIRONMENT: 'development',
  PESAN_OPERATOR_KEY: KEY,
} as Env;
const LOCAL = 'http://127.0.0.1:5199';

function memoryStore() {
  const s = {
    open: false,
    inserted: [] as Record<string, unknown>[],
    rows: [] as SecretMessage[],
    patches: [] as { id: string; patch: Record<string, unknown> }[],
  };
  const store: PesanStore = {
    async isOpen() {
      return s.open;
    },
    async setOpen(open) {
      s.open = open;
    },
    async insert(row) {
      s.inserted.push({ ...row });
    },
    async list() {
      return s.rows;
    },
    async patch(id, patch) {
      s.patches.push({ id, patch: { ...patch } });
    },
  };
  return { s, store };
}

let mem = memoryStore();
beforeEach(() => {
  mem = memoryStore();
  setPesanStore(() => mem.store);
  resetPesanRate();
});

const post = (body: unknown, ip = '36.71.5.9') =>
  app.request(
    '/api/pesan',
    {
      method: 'POST',
      headers: {
        origin: 'https://artificials.net',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': ip,
      },
      body: JSON.stringify(body),
    },
    { ...env, APP_URL: 'https://artificials.net' },
  );
const admin = (path: string, init: RequestInit = {}, key: string | null = KEY, e: Env = env) =>
  app.request(
    path,
    {
      ...init,
      headers: {
        origin: LOCAL,
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...(init.headers ?? {}),
      },
    },
    e,
  );

describe('secret messages: sending', () => {
  it('refuses messages while the session is closed', async () => {
    const r = await post({ to: 'Bu Sari', body: 'Terima kasih!', captcha: '' });
    expect(r.status).toBe(403);
    expect(mem.s.inserted).toHaveLength(0);
  });

  it('stores only the recipient and the message, nothing about the sender', async () => {
    mem.s.open = true;
    const r = await post({
      to: '  Bu Sari ',
      body: 'Terima kasih!',
      captcha: '',
      name: 'Budi',
      email: 'x@y.z',
    });
    expect(r.status).toBe(200);
    expect(mem.s.inserted).toEqual([{ to_name: 'Bu Sari', body: 'Terima kasih!' }]);
  });

  it('rejects empty or too long input', async () => {
    mem.s.open = true;
    expect((await post({ to: 'x'.repeat(61), body: 'hai', captcha: '' })).status).toBe(400);
    expect((await post({ to: 'Bu Sari', body: 'x'.repeat(281), captcha: '' })).status).toBe(400);
    expect((await post({ to: '   ', body: 'hai', captcha: '' })).status).toBe(400);
    expect(mem.s.inserted).toHaveLength(0);
  });

  it('limits how fast one connection can send', async () => {
    mem.s.open = true;
    const codes = [];
    for (let i = 0; i < 31; i++)
      codes.push((await post({ to: 'A', body: `pesan ${i}`, captcha: '' }, '1.2.3.4')).status);
    expect(codes.slice(0, 30).every((c) => c === 200)).toBe(true);
    expect(codes[30]).toBe(429);
    expect((await post({ to: 'A', body: 'lain', captcha: '' }, '5.6.7.8')).status).toBe(200);
  });

  it('reports whether the session is open', async () => {
    mem.s.open = true;
    const r = await app.request('/api/pesan/status', {}, env);
    expect(await r.json()).toEqual({ open: true });
  });

  it('serves the send page without a sender field', async () => {
    const r = await app.request('/pesan', {}, { ...env, TURNSTILE_SITE_KEY: 'site-key' } as Env);
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain('Pesan Rahasia');
    expect(html).toContain('name="to"');
    expect(html).toContain('name="body"');
    expect(html).not.toMatch(/name="(from|sender|pengirim|nama)"/i);
    expect(r.headers.get('content-security-policy')).toContain('challenges.cloudflare.com');
  });
});

describe('secret messages: operator API', () => {
  it('needs the operator key', async () => {
    expect((await admin('/api/pesan/admin', {}, null)).status).toBe(401);
    expect((await admin('/api/pesan/admin', {}, 'wrong')).status).toBe(401);
    expect(
      (await admin('/api/pesan/admin', {}, KEY, { ...env, PESAN_OPERATOR_KEY: undefined } as Env))
        .status,
    ).toBe(503);
  });

  it('lists messages with the session state and CORS for the local console', async () => {
    mem.s.rows = [
      {
        id: '7d3c4b8e-0a1b-4c2d-9e8f-001122334455',
        to_name: 'A',
        body: 'B',
        status: 'pending',
        created_at: '2026-11-28T10:00:00Z',
      },
    ];
    const r = await admin('/api/pesan/admin');
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe(LOCAL);
    expect(await r.json()).toEqual({ messages: mem.s.rows, open: false });
  });

  it('answers the CORS preflight only for allowed origins', async () => {
    const ok = await app.request(
      '/api/pesan/admin/abc',
      { method: 'OPTIONS', headers: { origin: LOCAL, 'Access-Control-Request-Method': 'PATCH' } },
      env,
    );
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(LOCAL);
    expect(ok.headers.get('access-control-allow-headers')).toMatch(/authorization/i);
    const bad = await app.request(
      '/api/pesan/admin',
      { method: 'OPTIONS', headers: { origin: 'https://evil.example' } },
      env,
    );
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('lets the local console change status in production', async () => {
    const prod = { ...env, ENVIRONMENT: 'production' } as Env;
    const id = '7d3c4b8e-0a1b-4c2d-9e8f-001122334455';
    const r = await admin(
      `/api/pesan/admin/${id}`,
      { method: 'PATCH', body: JSON.stringify({ status: 'approved', body: 'Dikoreksi' }) },
      KEY,
      prod,
    );
    expect(r.status).toBe(200);
    expect(mem.s.patches).toEqual([{ id, patch: { status: 'approved', body: 'Dikoreksi' } }]);
    const bad = await admin(
      `/api/pesan/admin/${id}`,
      { method: 'PATCH', body: JSON.stringify({ status: 'deleted' }) },
      KEY,
      prod,
    );
    expect(bad.status).toBe(400);
  });

  it('opens and closes the session', async () => {
    const r = await admin('/api/pesan/admin/session', {
      method: 'POST',
      body: JSON.stringify({ open: true }),
    });
    expect(await r.json()).toEqual({ open: true });
    expect(mem.s.open).toBe(true);
  });

  it('keeps other cross-origin API writes blocked', async () => {
    const prod = { ...env, ENVIRONMENT: 'production' } as Env;
    const r = await app.request(
      '/api/pesan',
      {
        method: 'POST',
        headers: { origin: LOCAL, 'Content-Type': 'application/json' },
        body: '{}',
      },
      prod,
    );
    expect(r.status).toBe(403);
  });

  it('accepts the committee key until PESAN_OPERATOR_KEY is set', async () => {
    const committee = 'c'.repeat(40);
    const e = { ...env, PESAN_OPERATOR_KEY: undefined, UNDANGAN_ADMIN_KEY: committee } as Env;
    expect((await admin('/api/pesan/admin', {}, committee, e)).status).toBe(200);
    expect((await admin('/api/pesan/admin', {}, KEY, e)).status).toBe(401);
    expect((await admin('/api/pesan/admin', {}, committee, env)).status).toBe(401);
    const bad = await admin('/api/pesan/admin', {}, 'salah', e);
    expect(((await bad.json()) as { error: string }).error).toMatch(
      /belum memakai PESAN_OPERATOR_KEY/,
    );
  });

  it('ignores spaces around the operator key', async () => {
    const e = {
      ...env,
      PESAN_OPERATOR_KEY: ` ${KEY}
`,
    } as Env;
    expect((await admin('/api/pesan/admin', {}, ` ${KEY} `, e)).status).toBe(200);
    const bad = await admin('/api/pesan/admin', {}, 'salah', e);
    expect(((await bad.json()) as { error: string }).error).toBe('Kunci operator salah.');
  });

  it('takes messages in production without Turnstile while the session is open', async () => {
    mem.s.open = true;
    const prod = { ...env, ENVIRONMENT: 'production' } as Env;
    const r = await app.request(
      '/api/pesan',
      {
        method: 'POST',
        headers: {
          origin: 'https://artificials.net',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '9.9.9.9',
        },
        body: JSON.stringify({ to: 'Bu Sari', body: 'Halo', captcha: '' }),
      },
      prod,
    );
    expect(r.status).toBe(200);
    expect(mem.s.inserted).toEqual([{ to_name: 'Bu Sari', body: 'Halo' }]);
  });
});

describe('secret messages: public wall', () => {
  const row = (id: number, status: SecretMessage['status'], at: string): SecretMessage => ({
    id: `00000000-0000-4000-8000-00000000000${id}`,
    to_name: `Tujuan ${id}`,
    body: `Isi ${id}`,
    status,
    created_at: at,
  });

  it('lists only approved messages, newest first, without ids or status', async () => {
    mem.s.rows = [
      row(1, 'shown', '2026-12-10T10:00:00.000Z'),
      row(2, 'pending', '2026-12-10T11:00:00.000Z'),
      row(3, 'approved', '2026-12-10T12:00:00.000Z'),
      row(4, 'rejected', '2026-12-10T13:00:00.000Z'),
    ];
    const r = await app.request('/api/pesan/publik', {}, env);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      messages: [
        { to: 'Tujuan 3', body: 'Isi 3', at: '2026-12-10T12:00:00.000Z' },
        { to: 'Tujuan 1', body: 'Isi 1', at: '2026-12-10T10:00:00.000Z' },
      ],
    });
  });

  it('needs no key', async () => {
    const r = await app.request('/api/pesan/publik', {}, { ...env, PESAN_OPERATOR_KEY: '' } as Env);
    expect(r.status).toBe(200);
  });

  it('serves the wall page with a strict CSP', async () => {
    const r = await app.request('/pesan/semua', {}, env);
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain('Semua Pesan Rahasia');
    expect(html).toContain('/api/pesan/publik');
    expect(r.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(r.headers.get('x-robots-tag')).toContain('noindex');
  });
});

describe('secret messages: pinned spot on the wall', () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i): SecretMessage => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      to_name: `T${i}`,
      body: `B${i}`,
      status: 'approved',
      created_at: `2026-12-10T10:${String(i).padStart(2, '0')}:00.000Z`,
    }));
  const pin = '00000000-0000-4000-8000-000000000000'; // the oldest message

  it('puts a pinned message at its spot, however many newer messages there are', () => {
    for (const n of [12, 30]) {
      const out = publicMessages(rows(n), { [pin]: 10 });
      expect(out).toHaveLength(n);
      expect(out[9]!.to).toBe('T0');
      expect(out[0]!.to).toBe(`T${n - 1}`);
    }
  });

  it('puts it last when there are fewer messages than its spot', () => {
    const out = publicMessages(rows(4), { [pin]: 10 });
    expect(out.map((m) => m.to)).toEqual(['T3', 'T2', 'T1', 'T0']);
  });

  it('never shows a pinned message the operator did not approve', () => {
    const r = rows(12);
    r[0]!.status = 'rejected';
    expect(publicMessages(r, { [pin]: 10 }).some((m) => m.to === 'T0')).toBe(false);
  });

  it('pins the Daril message at spot 10', () => {
    expect(WALL_PINS['fd8184f8-7916-4b1a-87f2-7df692993b2b']).toBe(10);
  });
});
