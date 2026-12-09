import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { d1PesanStore } from '../worker/pesan';

/** Minimal D1 on top of node:sqlite, enough for the store's queries. */
function fakeD1() {
  const { DatabaseSync } = createRequire(import.meta.url)(
    'node:sqlite',
  ) as typeof import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    first: async <T>() => (db.prepare(sql).get(...(args as never[])) ?? null) as T | null,
    all: async <T>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => ({
      meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) },
    }),
  });
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (list: { run: () => Promise<unknown> }[]) => {
      for (const s of list) await s.run();
      return [];
    },
  } as unknown as D1Database;
}

describe('pesan D1 store', () => {
  it('creates its tables and keeps session, messages and edits', async () => {
    const store = d1PesanStore(fakeD1());
    expect(await store.isOpen()).toBe(false);
    await store.setOpen(true);
    expect(await store.isOpen()).toBe(true);
    await store.insert({ to_name: 'Pak Budi', body: 'Selamat!' });
    await store.insert({ to_name: 'Bu Ani', body: 'Terima kasih' });
    const rows = await store.list();
    expect(rows.map((r) => [r.to_name, r.status])).toEqual([
      ['Pak Budi', 'pending'],
      ['Bu Ani', 'pending'],
    ]);
    await store.patch(rows[0].id, { status: 'approved', body: 'Selamat ya!' });
    const after = await store.list();
    expect(after[0]).toMatchObject({
      status: 'approved',
      body: 'Selamat ya!',
      to_name: 'Pak Budi',
    });
    await store.setOpen(false);
    expect(await store.isOpen()).toBe(false);
  });
});
