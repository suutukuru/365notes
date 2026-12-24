import { applyD1Migrations, env } from "cloudflare:test";
import { expect, it } from "vitest";

it("日記のデータを作品へ引き継ぐ（文章を一つも落とさず、公開していないものを公開しない）", async () => {
  const db = env.DB;
  for (const t of ["passkey", "recovery_codes", "cheers", "reports", "retired_handles", "notices", "writing_days", "part_versions", "part_tombstones", "parts", "works", "legacy_drafts", "profiles", "session", "account", "verification", "user", "d1_migrations"])
    await db.exec(`DROP TABLE IF EXISTS "${t}"`);
  const split = env.TEST_MIGRATIONS.findIndex((m) => m.name.startsWith("0003"));
  await applyD1Migrations(db, env.TEST_MIGRATIONS.slice(0, split));

  const at = "2026-01-01T00:00:00Z";
  const run = (sql: string, ...a: unknown[]) => db.prepare(sql).bind(...a).run();
  await run(`INSERT INTO "user" VALUES ('u','n','e',0,NULL,?,?)`, at, at);
  await run(`INSERT INTO profiles VALUES ('u','han','名','',NULL,'Asia/Tokyo','vertical',?,?)`, at, at);
  await run(`INSERT INTO books VALUES ('b24','u',2024,NULL,?), ('b26','u',2026,NULL,?)`, at, at);
  const entry = (id: string, book: string, date: string, text: string, vis: string) =>
    run(
      `INSERT INTO entries (id,book_id,user_id,entry_date,content,char_count,visibility,revision,rand,created_at,recorded_date,recorded_tz,updated_at)
       VALUES (?,?,'u',?,?,?,?,2,0.5,?,?,'Asia/Tokyo',?)`,
      id, book, date, text, text.length, vis, at, date, at,
    );
  await entry("a", "b24", "2024-12-31", "閏年の大晦日", "private");
  await entry("b", "b26", "2026-03-01", "公開の日", "public");
  await entry("c", "b26", "2026-03-02", "非公開の日", "private");
  const draft = (date: string, text: string, base = 2) => run(`INSERT INTO entry_drafts VALUES ('u',?,?,'vertical',?,1,?)`, date, text, base, at);
  await draft("2026-03-01", "推敲中");
  await draft("2026-03-05", "下書きだけ");
  await draft("2026-03-02", "古い版をもとにした下書き", 1);
  await entry("d", "b26", "2026-03-03", "空白だけの下書きがある日", "private");
  await draft("2026-03-03", "\n　\n");
  await draft("2025-01-01", "本のない年の下書き");
  await run(`INSERT INTO entry_tombstones VALUES ('u','2026-01-10',7)`);

  await applyD1Migrations(db, env.TEST_MIGRATIONS);

  const works = (await db.prepare(`SELECT title, start_date, days, visibility, writing_direction AS d FROM works ORDER BY start_date`).all()).results;
  expect(works).toEqual([
    { title: "2024年の本", start_date: "2024-01-01", days: 366, visibility: "private", d: "vertical" },
    { title: "2025年の本", start_date: "2025-01-01", days: 365, visibility: "private", d: "vertical" },
    { title: "2026年の本", start_date: "2026-01-01", days: 365, visibility: "public", d: "vertical" },
  ]);
  const parts = (
    await db.prepare(`SELECT w.start_date AS s, p.day, p.content, p.revision AS r, p.released_content AS rel FROM parts p JOIN works w ON w.id = p.work_id ORDER BY s, day`).all()
  ).results;
  expect(parts).toEqual([
    { s: "2024-01-01", day: 366, content: "閏年の大晦日", r: 2, rel: null },
    { s: "2025-01-01", day: 1, content: "本のない年の下書き", r: 1, rel: null },
    { s: "2026-01-01", day: 60, content: "推敲中", r: 3, rel: "公開の日" },
    { s: "2026-01-01", day: 61, content: "非公開の日", r: 2, rel: null },
    { s: "2026-01-01", day: 62, content: "空白だけの下書きがある日", r: 2, rel: null },
    { s: "2026-01-01", day: 64, content: "下書きだけ", r: 1, rel: null },
  ]);
  expect((await db.prepare(`SELECT entry_date AS d, content FROM legacy_drafts`).all()).results).toEqual([
    { d: "2026-03-02", content: "古い版をもとにした下書き" },
  ]);
  // 書いた日の字数は、合わせると、いまの字数になる
  expect(await db.prepare(`SELECT SUM(chars) AS n FROM writing_days`).first()).toEqual(await db.prepare(`SELECT SUM(chars) AS n FROM works`).first());
  expect((await db.prepare(`SELECT day, last_revision AS r FROM part_tombstones`).all()).results).toEqual([{ day: 10, r: 7 }]);
});
