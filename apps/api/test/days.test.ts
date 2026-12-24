import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { MIGRATIONS } from "../src/lib/migrations";
import { addDays, newUser, newWork, tokyoToday, write } from "./helpers";

const json = async (r: Response | Promise<Response>) => (await r).json<any>();
type U = Awaited<ReturnType<typeof newUser>>;
const put = (u: U, id: string, day: number, content: string, base: number, daysAgo = 0) =>
  u.req("PUT", `/api/me/works/${id}/parts/${day}`, { content, base_revision: base, written_at: Date.now() - daysAgo * 86_400_000 });
const days = async (u: U, id: string) => Object.fromEntries((await json(u.req("GET", `/api/me/works/${id}`))).days.map((d: any) => [d.date, d.chars]));

describe("何日に何字書いたか", () => {
  it("保存のたびに、前の文との差を書いた日に足す。届かなかった保存・消した文・期間の変更でも合う", async () => {
    const u = await newUser();
    const id = await newWork(u, { dated: false });
    const [today, ago2] = [tokyoToday(), addDays(tokyoToday(), -2)];
    // 圏外で二日前に書いた文が、いま届いた
    expect((await put(u, id, 1, "あいうえお", 0, 2)).status).toBe(200);
    expect((await put(u, id, 1, "あいうえおかき", 1)).status).toBe(200);
    expect(await days(u, id)).toEqual({ [ago2]: 5, [today]: 2 });
    // 食い違って断られた保存は、数えない
    expect((await put(u, id, 1, "べつの端末の、とても長い文", 1)).status).toBe(409);
    expect((await put(u, id, 1, "べつの端末の、とても長い文", 0)).status).toBe(409);
    // 新しい文と、減らした文
    await put(u, id, 2, "かきくけ", 0);
    await put(u, id, 1, "あ", 2);
    expect(await days(u, id)).toEqual({ [ago2]: 5, [today]: 0 });
    expect((await u.req("DELETE", `/api/me/works/${id}/parts/2?revision=1`)).status).toBe(204);
    expect(await days(u, id)).toEqual({ [ago2]: 5, [today]: -4 });
    // 先の時刻は信じない
    await put(u, id, 3, "さしす", 0, -5);
    expect(await days(u, id)).toEqual({ [ago2]: 5, [today]: -1 });
    await u.req("PUT", `/api/me/works/${id}/period`, { dated: true });
    expect(await days(u, id)).toEqual({ [ago2]: 5, [today]: -1 });
  });

  it("本人のすべての本が、本ごとに返る。ほかの人には返らず、作品を消すか退会すると消える", async () => {
    const [u, other] = [await newUser(), await newUser()];
    const [a, b] = [await newWork(u, { title: "甲" }), await newWork(u, { title: "乙" })];
    await write(u, a, 1, "あいう");
    await write(u, b, 1, "あい");
    const mine = (await json(u.req("GET", "/api/me/days"))).days;
    expect(mine.map((d: any) => [d.title, d.date, d.chars]).sort()).toEqual([["乙", tokyoToday(), 2], ["甲", tokyoToday(), 3]]);
    expect((await json(other.req("GET", "/api/me/days"))).days).toEqual([]);
    const left = async () => (await env.DB.prepare(`SELECT work_id FROM writing_days WHERE work_id IN (?, ?)`).bind(a, b).all()).results.length;
    await u.req("DELETE", `/api/me/works/${a}`);
    expect(await left()).toBe(1);
    expect((await u.req("DELETE", "/api/me", { confirm: true })).ok).toBe(true);
    expect(await left()).toBe(0);
  });

  it("前から書いていた分は、履歴から割り出す", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const db = env.DB;
    await write(u, id, 1, "あいうえおかきくけこ");
    await db.prepare(`UPDATE parts SET revision = 9, updated_at = '2026-05-03T01:00:00.000Z' WHERE work_id = ?`).bind(id).run();
    // 日本時間では 5月2日 と 5月3日
    const v = (rev: number, n: number, at: string) => db.prepare(`INSERT INTO part_versions VALUES (?, 1, ?, 'x', ?, ?)`).bind(id, rev, n, at).run();
    await v(2, 4, "2026-05-01T16:00:00.000Z");
    await v(5, 7, "2026-05-02T15:30:00.000Z");
    await db.prepare(`DELETE FROM writing_days`).run();
    const { sql } = MIGRATIONS.find((m) => m.name.startsWith("0011"))!;
    await db.prepare(sql.slice(sql.indexOf("INSERT INTO"))).run();
    expect(await days(u, id)).toEqual({ "2026-05-02": 4, "2026-05-03": 6 });
  });
});
