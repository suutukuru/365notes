import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { insertHeadline, toRows } from "../../web/lib/typeset";
import { countBody as webCount } from "../../web/lib/typeset";
import { countBody, headlines } from "../src/lib/text";
import { addDays, anon, newUser, newWork, publish, release, tokyoToday, write } from "./helpers";

const json = async (r: Response | Promise<Response>) => (await r).json<any>();
type U = Awaited<ReturnType<typeof newUser>>;
const get = (u: U, id: string) => json(u.req("GET", `/api/me/works/${id}`));
const period = (u: U, id: string, body: unknown) => u.req("PUT", `/api/me/works/${id}/period`, body);
const days = async (u: U, id: string) => (await get(u, id)).parts.map((p: any) => [p.day, p.opening]);
/** 控えの数が、数え直した数と同じか */
async function counted(id: string) {
  const r = await env.DB.prepare(
    `SELECT written, chars, released, released_chars, released_last, released_new,
       (SELECT COUNT(*) FROM parts p WHERE p.work_id = w.id AND content <> '') AS a, (SELECT COALESCE(SUM(char_count), 0) FROM parts p WHERE p.work_id = w.id) AS b,
       (SELECT COUNT(released_content) FROM parts p WHERE p.work_id = w.id) AS c, (SELECT COALESCE(SUM(released_chars), 0) FROM parts p WHERE p.work_id = w.id) AS d,
       (SELECT COALESCE(MAX(day), 0) FROM parts p WHERE p.work_id = w.id AND released_content IS NOT NULL) AS e,
       (SELECT COALESCE(MAX(released_at), '') FROM parts p WHERE p.work_id = w.id AND released_content IS NOT NULL) AS f FROM works w WHERE id = ?`,
  ).bind(id).first<any>();
  expect([r.written, r.chars, r.released, r.released_chars, r.released_last, r.released_new]).toEqual([r.a, r.b, r.c, r.d, r.e, r.f]);
}

describe("日付と結びつけない作品", () => {
  it("何も選ばなければ結びつかず、はじめた日に何回でも書ける。読む人には日付を渡さない", async () => {
    const u = await newUser();
    const work = (await json(u.req("POST", "/api/me/works", { title: "回", period: "from_today" }))).work;
    expect(work).toMatchObject({ dated: 0, heading: "none", finished_at: null, last: 0 });
    for (const d of [1, 2, 999]) expect((await write(u, work.id, d, `${d}回`)).status).toBe(200);
    expect((await write(u, work.id, 1000, "x")).status).toBe(400);
    await u.req("PATCH", `/api/me/works/${work.id}`, { heading: "day_date" });
    await publish(u, work.id);
    await release(u, work.id, 2);
    expect((await json(anon().req("GET", `/api/works/${work.id}/parts/2`))).part.date).toBeNull();
    expect((await get(u, work.id)).work).toMatchObject({ last: 999, released_last: 2 });
  });
});

describe("期間を変える", () => {
  it("日付と結びついたまま動かすと、書いた日付は変わらず、第何日だけが変わる", async () => {
    const u = await newUser();
    const id = await newWork(u, {}, 10);
    const s = (await get(u, id)).work.start_date;
    await write(u, id, 3, "三");
    await write(u, id, 4, "四");
    await write(u, id, 4, "四の二", 1);
    const r = await json(period(u, id, { period: "from_date", start: addDays(s, -5) }));
    expect(r).toMatchObject({ moved: true, work: { start_date: addDays(s, -5), written: 2, last: 9 } });
    expect(await days(u, id)).toEqual([[8, "三"], [9, "四の二"]]);
    expect((await json(u.req("GET", `/api/me/works/${id}/parts/9/versions`))).versions).toHaveLength(1);
    // 前へ動かし直して、番号が重なる動きでも失われない
    await period(u, id, { period: "from_date", start: addDays(s, -4) });
    expect(await days(u, id)).toEqual([[7, "三"], [8, "四の二"]]);
    // 書いた日が外に出るなら変えない
    const bad = await period(u, id, { period: "from_date", start: addDays(s, 3) });
    expect([bad.status, (await json(bad)).error]).toEqual([409, "parts_outside"]);
    expect((await period(u, id, { period: "from_date", start: "2020-01-01" })).status).toBe(409);
    expect(await days(u, id)).toHaveLength(2);
    await counted(id);
  });

  it("番号が変わったあと、古い番号のまま書いた端末は別の頁を上書きしない", async () => {
    const u = await newUser();
    const id = await newWork(u, {}, 10);
    const s = (await get(u, id)).work.start_date;
    for (const d of [1, 2, 3]) await write(u, id, d, `${d}`);
    await period(u, id, { period: "from_date", start: addDays(s, -1) });
    for (const d of [1, 2, 3]) expect((await write(u, id, d, "古い端末", 1)).status, `${d}`).toBe(409);
    expect(await days(u, id)).toEqual([[2, "1"], [3, "2"], [4, "3"]]);
  });

  it("結びつきを外すと書かなかった日を詰め、公開もそのまま続く。結び直すこともできる", async () => {
    const u = await newUser();
    const id = await newWork(u, {}, 10);
    for (const d of [2, 5, 9]) await write(u, id, d, `${d}日`);
    await u.req("PATCH", `/api/me/works/${id}/parts/5`, { heading: "date" });
    await publish(u, id);
    await release(u, id, 5);
    expect((await json(period(u, id, { dated: false }))).work).toMatchObject({ dated: 0, released_last: 2, released: 1 });
    expect(await days(u, id)).toEqual([[1, "2日"], [2, "5日"], [3, "9日"]]);
    expect((await json(anon().req("GET", `/api/works/${id}`))).parts.map((p: any) => p.day)).toEqual([2]);
    await counted(id);
    expect((await json(period(u, id, { dated: true }))).work).toMatchObject({ dated: 1, heading: "day" });
    // 今日はじめたことにすると、三回ぶんは入らない
    expect((await period(u, id, { dated: true, period: "from_today" })).status).toBe(409);
    await period(u, id, { dated: false });
    expect((await period(u, id, { dated: false, period: "from_today" })).status).toBe(200);
    expect((await get(u, id)).work.start_date).toBe(tokyoToday());
  });

  it("他人の作品は動かせず、おかしな入力は受け付けない", async () => {
    const [u, other] = [await newUser(), await newUser()];
    const id = await newWork(u);
    expect((await period(other, id, { dated: false })).status).toBe(404);
    expect((await other.req("POST", `/api/me/works/${id}/release`, { parts: [{ day: 1, revision: 1 }] })).status).toBe(404);
    for (const b of [{ period: "x" }, { period: "from_date" }, { period: "from_date", start: "2026-02-31" }, { period: "from_date", start: "2999-01-01" }, { dated: 1 }]) expect((await period(u, id, b)).status).toBe(400);
  });
});

describe("書き終える・まとめて公開", () => {
  it("書き終えると完結になり、いつでもまた書きはじめられる", async () => {
    const u = await newUser();
    const id = await newWork(u);
    await write(u, id, 1, "文");
    await publish(u, id);
    await release(u, id, 1);
    const seen = async () => (await json(anon().req("GET", `/api/works/${id}`))).work.finished;
    expect(await seen()).toBe(0);
    const { work } = await json(u.req("PATCH", `/api/me/works/${id}`, { finished: true }));
    expect(work.finished_at).toBeTruthy();
    expect((await json(u.req("PATCH", `/api/me/works/${id}`, { title: "新" }))).work.finished_at).toBe(work.finished_at);
    expect(await seen()).toBe(1);
    expect((await json(u.req("PATCH", `/api/me/works/${id}`, { finished: false }))).work.finished_at).toBeNull();
    expect((await u.req("PATCH", `/api/me/works/${id}`, { finished: "はい" })).status).toBe(400);
  });

  it("見た版と同じ頁だけを、まとめて出す", async () => {
    const u = await newUser();
    const id = await newWork(u);
    for (const d of [1, 2, 3, 4]) await write(u, id, d, `${d}`);
    await publish(u, id);
    await release(u, id, 1);
    await write(u, id, 1, "直し", 1);
    await write(u, id, 3, "別の端末", 1);
    const r = await json(u.req("POST", `/api/me/works/${id}/release`, { parts: [{ day: 2, revision: 1 }, { day: 3, revision: 1 }, { day: 4, revision: 1 }] }));
    expect(r).toMatchObject({ released: 2, work: { released: 3, released_last: 4 } });
    expect((await json(anon().req("GET", `/api/works/${id}/parts/1`))).part.content).toBe("1");
    expect((await anon().req("GET", `/api/works/${id}/parts/3`)).status).toBe(404);
    await counted(id);
    expect((await u.req("POST", `/api/me/works/${id}/release`, { parts: [] })).status).toBe(400);
    await u.req("DELETE", `/api/me/works/${id}/parts/4/release`);
    await counted(id);
    expect((await get(u, id)).work.released_last).toBe(2);
  });
});

describe("見出し", () => {
  const text = "前の文。\n[見出し：雨の街]\n降っている。\n［＃見出し　二 ｜夜《よる》］\n[見出し：]\n終わり。";
  it("目次に出て、字数は中の文字だけを数える（画面と API で同じ）", () => {
    expect(headlines(text)).toEqual([{ text: "雨の街", at: text.indexOf("雨の街") }, { text: "二 ｜夜《よる》", at: text.indexOf("二 ｜夜") }]);
    expect(countBody(text)).toBe(webCount(text));
    expect(countBody("[見出し：雨の街]")).toBe(3);
    const rows = toRows(text, { indent: true, blankLines: "paragraph" });
    expect(rows.map((r) => [r.segs.map((s) => s.text).join(""), !!r.headline])).toEqual([["前の文。", false], ["雨の街", true], ["降っている。", false], ["二 夜", true], ["終わり。", false]]);
    expect(rows[1]!.segs[0]!.start).toBe(text.indexOf("雨の街"));
  });
  it("カーソルは括弧の中。選んだ文字はそのまま見出しになる", () => {
    expect(insertHeadline("朝。\n夜。", 2, 2)).toEqual({ text: "朝。\n[見出し：]\n夜。", start: 8, end: 8 });
    expect(insertHeadline("雨の街\n夜。", 0, 3)).toEqual({ text: "[見出し：雨の街]\n夜。", start: 8, end: 8 });
  });
  it("公開した文の見出しだけが、読む人の目次に出る", async () => {
    const u = await newUser();
    const id = await newWork(u);
    await write(u, id, 1, "[見出し：一]\n文");
    await publish(u, id);
    await release(u, id, 1);
    await write(u, id, 1, "[見出し：直した題]\n文", 1);
    await write(u, id, 2, "[見出し：まだ秘密]\n文");
    const r = await json(anon().req("GET", `/api/works/${id}`));
    expect(r.parts.map((p: any) => p.headings.map((h: any) => h.text))).toEqual([["一"]]);
    expect(JSON.stringify(r)).not.toMatch(/秘密|直した題/);
    expect((await get(u, id)).parts[1].headings).toEqual([{ text: "まだ秘密", at: 5 }]);
  });
});
