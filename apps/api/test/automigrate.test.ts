import { env } from "cloudflare:test";
import { expect, it } from "vitest";
import { migrate, statements } from "../src/lib/migrate";

const files = (import.meta as any).glob("../migrations/*.sql", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const all = Object.entries(files).map(([p, sql]) => ({ name: p.split("/").pop()!, sql }));
const tidy = (s: string | null) => (s ?? "").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim();
const shape = async () =>
  (await env.DB.prepare(`SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf%' AND name <> 'd1_migrations' ORDER BY type, name`).all<any>()).results.map((r) => [r.type, r.name, tidy(r.sql)]);

it("自分で行う移行は、wrangler で行ったものと同じ形になる。同時に始まっても、二度行っても壊れない", async () => {
  expect(all).toHaveLength(env.TEST_MIGRATIONS.length);
  const expected = await shape();
  await env.DB.batch([
    env.DB.prepare(`PRAGMA defer_foreign_keys = ON`),
    ...expected.filter(([t]) => t === "table").map(([, n]) => env.DB.prepare(`DROP TABLE "${n}"`)),
    env.DB.prepare(`DROP TABLE d1_migrations`),
  ]);
  expect(await shape()).toEqual([]);
  await Promise.all([migrate(env.DB, all), migrate(env.DB, all), migrate(env.DB, all)]);
  await migrate(env.DB, all);
  expect(await shape()).toEqual(expected);
  expect((await env.DB.prepare(`SELECT COUNT(*) AS n FROM d1_migrations`).first<any>()).n).toBe(all.length);
});

it("途中で失敗した移行は、何も残さない", async () => {
  await expect(migrate(env.DB, [{ name: "9999_bad.sql", sql: "CREATE TABLE half (a); INSERT INTO nowhere VALUES (1);" }])).rejects.toThrow();
  expect((await shape()).some(([, n]) => n === "half")).toBe(false);
  expect(await env.DB.prepare(`SELECT 1 FROM d1_migrations WHERE name = '9999_bad.sql'`).first()).toBeNull();
});

it("文字列や注釈の中のセミコロンでは切らない", () => {
  expect(statements(`-- a;b\nINSERT INTO t VALUES ('x;''y'); CREATE TRIGGER r AFTER INSERT ON t BEGIN UPDATE t SET a = 1; END; SELECT 1`)).toEqual([
    `INSERT INTO t VALUES ('x;''y')`,
    `CREATE TRIGGER r AFTER INSERT ON t BEGIN UPDATE t SET a = 1; END`,
    `SELECT 1`,
  ]);
});
