import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../worker/index';
import {
  GUEST_LIST,
  listCode,
  newCode,
  parseCode,
  pickNumber,
  resetUndanganRate,
  setUndanganStore,
  type Gender,
  type Guest,
  type UndanganStore,
} from '../worker/undangan';
import type { Env } from '../worker/types';

const KEY = 'u'.repeat(40);
const env = {
  APP_URL: 'https://artificials.net',
  ENVIRONMENT: 'production',
  UNDANGAN_ADMIN_KEY: KEY,
} as Env;
const ORIGIN = 'https://artificials.net';

function memoryStore() {
  const rows: Guest[] = [];
  let seq = 0;
  const store: UndanganStore = {
    async byCode(code) {
      return rows.find((r) => r.code === code) ?? null;
    },
    async byVip(no) {
      return rows.find((r) => r.vip_no === no) ?? null;
    },
    async insert(row) {
      if (row.vip_no != null && rows.some((r) => r.vip_no === row.vip_no))
        throw new Error('duplicate vip');
      const g: Guest = {
        ...row,
        id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
        number: null,
        registered_at: new Date(seq * 1000).toISOString(),
        checked_in_at: null,
      };
      rows.push(g);
      return g;
    },
    async rename(code, patch) {
      const g = rows.find((r) => r.code === code && !r.checked_in_at);
      if (g) Object.assign(g, patch);
      return !!g;
    },
    async list() {
      return rows.map((r) => ({ ...r }));
    },
    async checkIn(code, number, at) {
      const g = rows.find((r) => r.code === code);
      if (!g || g.checked_in_at) return 'already';
      if (number != null && rows.some((r) => r.gender === g.gender && r.number === number))
        return 'taken';
      g.number = number;
      g.checked_in_at = at;
      return 'ok';
    },
    async undo(id) {
      const g = rows.find((r) => r.id === id);
      if (g) Object.assign(g, { number: null, checked_in_at: null });
    },
    async remove(id) {
      const i = rows.findIndex((r) => r.id === id);
      if (i >= 0) rows.splice(i, 1);
    },
  };
  return { rows, store };
}

let mem = memoryStore();
beforeEach(() => {
  mem = memoryStore();
  setUndanganStore(() => mem.store);
  resetUndanganRate();
});

const json = (path: string, body?: unknown, init: RequestInit = {}, e: Env = env) =>
  app.request(
    path,
    {
      method: body === undefined ? 'GET' : 'POST',
      ...init,
      headers: {
        origin: ORIGIN,
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '36.71.5.9',
        ...(init.headers ?? {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    e,
  );
const admin = (path: string, body?: unknown, key: string | null = KEY, init: RequestInit = {}) =>
  json(path, body, { ...init, headers: key ? { Authorization: `Bearer ${key}` } : {} });

// Response bodies in these tests are plain JSON objects.
const body = async (r: Response | Promise<Response>): Promise<any> => (await r).json();

const guest = (gender: Gender | null, number: number | null = null): Guest => ({
  id: crypto.randomUUID(),
  code: newCode(),
  name: 'x',
  gender,
  vip_no: gender ? null : 1,
  number,
  registered_at: '',
  checked_in_at: number ? 'now' : null,
});

describe('undangan: numbers', () => {
  it('codes are 10 unambiguous characters and the QR prefix is accepted', () => {
    const c = newCode();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(parseCode(`oa26-${c.toLowerCase()}`)).toBe(c);
    expect(parseCode('OA26-0O1I')).toBeNull();
  });

  it('completes a pair before opening a new number', () => {
    const list = [guest('L', 4), guest('L', 9), guest('P', 9), guest('P'), guest('P')];
    for (let i = 0; i < 20; i++) expect(pickNumber('P', list)).toBe(4);
    const n = pickNumber('L', list);
    expect([4, 9]).not.toContain(n);
  });

  it('draws new numbers within the size of the larger group', () => {
    const list = [guest('L'), guest('L'), guest('L'), guest('P')];
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(pickNumber('L', list, () => i / 200));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('pairs everyone of the smaller group whatever the arrival order', () => {
    for (let run = 0; run < 50; run++) {
      const list: Guest[] = [];
      const order: Gender[] = [...Array(13).fill('L'), ...Array(9).fill('P')].sort(
        () => Math.random() - 0.5,
      );
      for (const g of order) list.push(guest(g));
      for (const g of list) g.number = pickNumber(g.gender as Gender, list);
      const men = list.filter((g) => g.gender === 'L').map((g) => g.number);
      const women = list.filter((g) => g.gender === 'P').map((g) => g.number);
      expect(new Set(men).size).toBe(13);
      expect(new Set(women).size).toBe(9);
      expect(women.every((n) => men.includes(n))).toBe(true);
      expect(Math.max(...(men as number[]))).toBeLessThanOrEqual(13);
    }
  });
});

describe('undangan: guest tickets', () => {
  it('registers a guest and lets them fix the name before check-in', async () => {
    const r = await json('/api/undangan/tiket', { name: '  Budi   Santoso ', gender: 'L' });
    expect(r.status).toBe(200);
    const t = await body(r);
    expect(t).toMatchObject({
      name: 'Budi Santoso',
      gender: 'L',
      vip: false,
      checkedIn: false,
      number: null,
    });
    const again = await body(
      json('/api/undangan/tiket', { name: 'Budi S.', gender: 'L', code: t.code }),
    );
    expect(again.code).toBe(t.code);
    expect(mem.rows).toHaveLength(1);
    expect(mem.rows[0].name).toBe('Budi S.');
  });

  it('rejects a bad group, a short name and cross-origin writes', async () => {
    expect((await json('/api/undangan/tiket', { name: 'Budi', gender: 'X' })).status).toBe(400);
    expect((await json('/api/undangan/tiket', { name: 'B', gender: 'L' })).status).toBe(400);
    const r = await json(
      '/api/undangan/tiket',
      { name: 'Budi', gender: 'L' },
      { headers: { origin: 'https://evil.example' } },
    );
    expect(r.status).toBe(403);
    expect(mem.rows).toHaveLength(0);
  });

  it('gives each VIP invitation one attendance ticket without a group', async () => {
    const a = await body(json('/api/undangan/vip', { no: 20, name: 'Sutan Andaran' }));
    const b = await body(json('/api/undangan/vip', { no: 20, name: 'Sutan Andaran' }));
    expect(a.code).toBe(b.code);
    expect(a).toMatchObject({ vip: true, gender: null });
    const s = await body(admin('/api/undangan/admin/checkin', { code: `OA26-${a.code}` }));
    expect(s.guest.number).toBeNull();
    expect(s.guest.checked_in_at).toBeTruthy();
  });

  it('shows the number on the guest page after the scan, and the ticket is then locked', async () => {
    const t = await body(json('/api/undangan/tiket', { name: 'Sari', gender: 'P' }));
    const first = await body(admin('/api/undangan/admin/checkin', { code: t.code }));
    expect(first.already).toBe(false);
    expect(first.guest.number).toBe(1);
    const twice = await body(admin('/api/undangan/admin/checkin', { code: t.code }));
    expect(twice).toMatchObject({ already: true, guest: { number: 1 } });
    const mine = await body(json(`/api/undangan/tiket/${t.code}`));
    expect(mine).toMatchObject({ checkedIn: true, number: 1, gender: 'P' });
    expect(
      (await json('/api/undangan/tiket', { name: 'Sari W', gender: 'P', code: t.code })).status,
    ).toBe(409);
  });

  it('answers 404 for unknown tickets', async () => {
    expect((await json('/api/undangan/tiket/ABCDEFGHJK')).status).toBe(404);
    expect((await admin('/api/undangan/admin/checkin', { code: 'ABCDEFGHJK' })).status).toBe(404);
    expect((await admin('/api/undangan/admin/checkin', { code: 'nope' })).status).toBe(400);
  });
});

describe('undangan: committee desk', () => {
  it('needs the committee key', async () => {
    expect((await admin('/api/undangan/admin', undefined, null)).status).toBe(401);
    expect((await admin('/api/undangan/admin', undefined, 'w'.repeat(40))).status).toBe(401);
    const off = await json(
      '/api/undangan/admin',
      undefined,
      { headers: { Authorization: `Bearer ${KEY}` } },
      {
        ...env,
        UNDANGAN_ADMIN_KEY: undefined,
      },
    );
    expect(off.status).toBe(503);
  });

  it('lists, registers walk-ins, undoes and deletes', async () => {
    const w = await body(admin('/api/undangan/admin/walkin', { name: 'Tamu Baru', gender: 'L' }));
    expect(w.guest).toMatchObject({ name: 'Tamu Baru', number: 1 });
    const { guests } = await body(admin('/api/undangan/admin'));
    expect(guests).toHaveLength(1);
    await admin('/api/undangan/admin/undo', { id: guests[0].id });
    expect(mem.rows[0]).toMatchObject({ number: null, checked_in_at: null });
    const del = await admin(`/api/undangan/admin/${guests[0].id}`, undefined, KEY, {
      method: 'DELETE',
    });
    expect(del.status).toBe(200);
    expect(mem.rows).toHaveLength(0);
  });

  it('pairs the first woman with the first man', async () => {
    const m = await body(json('/api/undangan/tiket', { name: 'Andi', gender: 'L' }));
    const w = await body(json('/api/undangan/tiket', { name: 'Dewi', gender: 'P' }));
    const a = await body(admin('/api/undangan/admin/checkin', { code: m.code }));
    const b = await body(admin('/api/undangan/admin/checkin', { code: w.code }));
    expect(b.guest.number).toBe(a.guest.number);
  });
});

describe('undangan: guest list', () => {
  it('lists 44 unique names, each in a group', () => {
    expect(GUEST_LIST).toHaveLength(44);
    expect(new Set(GUEST_LIST.map((x) => x.n.toLowerCase())).size).toBe(44);
    expect(GUEST_LIST.find((x) => x.n === 'Rara')?.g).toBe('P');
    expect(GUEST_LIST.find((x) => x.n === 'Hafizh')?.g).toBe('L');
  });

  it('gives each listed name one ticket, the same on every device', async () => {
    const a = await body(json('/api/undangan/tamu', { name: 'rara' }));
    const b = await body(json('/api/undangan/tamu', { name: ' Rara ' }));
    expect(a).toMatchObject({ name: 'Rara', gender: 'P', vip: false, checkedIn: false });
    expect(b.code).toBe(a.code);
    expect(a.code).toBe(await listCode('Rara'));
    expect(mem.rows).toHaveLength(1);
    const other = await body(json('/api/undangan/tamu', { name: 'Hafizh' }));
    expect(other.code).not.toBe(a.code);
    expect(other.gender).toBe('L');
  });

  it('refuses names that are not on the list', async () => {
    const r = await json('/api/undangan/tamu', { name: 'Orang Lain' });
    expect(r.status).toBe(404);
    expect(mem.rows).toHaveLength(0);
  });

  it('reuses a ticket the guest typed before the list existed', async () => {
    const typed = await body(json('/api/undangan/tiket', { name: 'Rara Amelia', gender: 'P' }));
    const t = await body(json('/api/undangan/tamu', { name: 'Rara' }));
    expect(t.code).toBe(typed.code);
    expect(mem.rows).toHaveLength(1);
  });

  it('lets the desk check in a listed guest who never opened the invitation', async () => {
    const r = await body(admin('/api/undangan/admin/tamu', { name: 'Daril' }));
    expect(r.guest).toMatchObject({ name: 'Daril', gender: 'L', number: 1 });
    const again = await body(json('/api/undangan/tamu', { name: 'Daril' }));
    expect(again).toMatchObject({ checkedIn: true, number: 1 });
    expect((await admin('/api/undangan/admin/tamu', { name: 'Daril' }, null)).status).toBe(401);
  });
});
