/** 移行の SQL を一文ずつに分ける。トリガーの中（BEGIN〜END）のセミコロンでは切らない */
export function statements(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  // 注釈・文字列・名前は、中身を見ずにひとかたまりとして扱う
  for (const [t] of sql.matchAll(/--[^\n]*|'(?:[^']|'')*'|"[^"]*"|\w+|\s+|[^]/g)) {
    if (t.startsWith("--")) continue;
    if (t !== ";" || (/^\s*CREATE\s+TRIGGER\b/i.test(cur) && !/\bEND\s*$/i.test(cur))) cur += t;
    else {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/**
 * まだ済んでいない移行を、名前の順に行う。記録は wrangler と同じ表に残すので、どちらで行ってもよい。
 * 一つの移行は、記録と合わせて全部行うか、まったく行わないか。同時に始まったときは、記録が重なったほうが取り消される
 */
export async function migrate(db: D1Database, migrations: { name: string; sql: string }[]): Promise<void> {
  const done = async () => new Set((await db.prepare(`SELECT name FROM d1_migrations`).all<{ name: string }>()).results.map((r) => r.name));
  let applied: Set<string>;
  try {
    applied = await done();
  } catch {
    await db.prepare(`CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`).run();
    applied = await done();
  }
  for (const m of [...migrations].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (applied.has(m.name)) continue;
    try {
      await db.batch([db.prepare(`INSERT INTO d1_migrations (name) VALUES (?)`).bind(m.name), ...statements(m.sql).map((s) => db.prepare(s))]);
    } catch (e) {
      if (!(await done()).has(m.name)) throw e; // ほかで済んでいたなら、続ける
    }
  }
}
