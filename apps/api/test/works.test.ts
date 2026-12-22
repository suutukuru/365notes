import { describe, expect, it } from "vitest";
import { addDays, anon, newUser, newWork, publish, release, tokyoToday, write } from "./helpers";

const json = async (r: Response | Promise<Response>) => (await r).json<any>();

describe("作品をはじめる", () => {
  it("今日から365日と、1月1日からの一年を選べて、何冊でも同時に書ける", async () => {
    const u = await newUser();
    const today = tokyoToday();
    const year = Number(today.slice(0, 4));
    const a = (await json(u.req("POST", "/api/me/works", { title: "  夜の  話 ", period: "from_today", writing_direction: "vertical" }))).work;
    expect(a).toMatchObject({ title: "夜の 話", start_date: today, days: 365, visibility: "private", writing_direction: "vertical", written: 0 });
    const b = (await json(u.req("POST", "/api/me/works", { period: "calendar" }))).work;
    const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
    expect(b).toMatchObject({ title: "", start_date: `${year}-01-01`, days: leap ? 366 : 365, writing_direction: "horizontal" });
    expect((await json(u.req("POST", "/api/me/works", { period: "calendar", year: year + 1 }))).work.start_date).toBe(`${year + 1}-01-01`);
    expect((await json(u.req("GET", "/api/me/works"))).works).toHaveLength(3);
    // 同じ日に、別々の作品へ書ける
    expect((await write(u, a.id, 1, "一冊目")).status).toBe(200);
    expect((await write(u, b.id, 1, "二冊目")).status).toBe(200);
  });

  it("おかしな入力は受け付けない", async () => {
    const u = await newUser();
    const post = async (b: unknown) => (await u.req("POST", "/api/me/works", b)).status;
    expect(await post({ period: "いつか" })).toBe(400);
    expect(await post({ period: "calendar", year: 1999 })).toBe(400);
    expect(await post({ period: "from_today", title: "あ".repeat(41) })).toBe(400);
    expect(await post({ period: "from_today", synopsis: "あ".repeat(401) })).toBe(400);
    expect((await anon().req("GET", "/api/me/works")).status).toBe(401);
  });

  it("題・向きは変えられるが、始まる日は変わらない。消すと中身ごと消える", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const before = (await json(u.req("GET", `/api/me/works/${id}`))).work;
    const after = (await json(u.req("PATCH", `/api/me/works/${id}`, { title: "新しい題", writing_direction: "vertical", start_date: "2000-01-01" }))).work;
    expect(after).toMatchObject({ title: "新しい題", writing_direction: "vertical", start_date: before.start_date });
    await write(u, id, 1, "消える");
    expect((await u.req("DELETE", `/api/me/works/${id}`)).status).toBe(204);
    expect((await u.req("GET", `/api/me/works/${id}`)).status).toBe(404);
    expect((await u.req("GET", `/api/me/works/${id}/parts/1`)).status).toBe(404);
  });
});

describe("第N日を書く", () => {
  it("版が一致するときだけ保存し、違えば 409 でサーバの文を返す", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const { part } = await json(write(u, id, 2, "書き初め𠮷\r\n二行目  "));
    expect(part).toMatchObject({ day: 2, content: "書き初め𠮷\n二行目", char_count: 9, revision: 1, released: false });
    expect((await write(u, id, 2, "もう一度新規で")).status).toBe(409);
    expect((await write(u, id, 2, "書き直し", 1)).status).toBe(200);
    const stale = await write(u, id, 2, "古い端末", 1);
    expect(stale.status).toBe(409);
    expect((await json(stale)).part.content).toBe("書き直し");
  });

  it("明後日より先・範囲の外の日・空の文・長すぎる文は書けない", async () => {
    const u = await newUser();
    const id = await newWork(u, {}, 0);
    expect((await write(u, id, 1, "今日")).status).toBe(200);
    expect((await write(u, id, 3, "明後日")).status).toBe(400);
    expect((await write(u, id, 0, "前日")).status).toBe(400);
    expect((await write(u, id, 366, "はみ出し")).status).toBe(400);
    const old = await newWork(u, {}, 400);
    expect((await write(u, old, 365, "終わったあとの直し")).status).toBe(200);
    expect((await write(u, old, 2, " \n ")).status).toBe(400);
    expect((await write(u, old, 2, "あ".repeat(20_001))).status).toBe(400);
    expect([400, 413]).toContain((await write(u, old, 2, "a" + "\u0301".repeat(100_000))).status);
  });

  it("長い空白の連続でも正規化が速い", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const t = Date.now();
    expect((await write(u, id, 1, " ".repeat(19_000) + "x" + " ".repeat(60_000))).status).toBe(200);
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it("白紙に戻すのは指定した版のときだけ。書き直すと版番号は続きから", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const del = async (rev: number) => (await u.req("DELETE", `/api/me/works/${id}/parts/1?revision=${rev}`)).status;
    await write(u, id, 1, "一版");
    await write(u, id, 1, "二版", 1);
    expect(await del(1)).toBe(409);
    expect(await del(2)).toBe(204);
    expect(await del(2)).toBe(204);
    expect((await json(write(u, id, 1, "書き直した"))).part.revision).toBe(3);
    expect((await write(u, id, 1, "古い端末", 1)).status).toBe(409);
    expect(await del(2)).toBe(409);
  });

  it("前後は書いた日だけをたどり、ちらっと見せる頁は前の日から最大12日", async () => {
    const u = await newUser();
    const id = await newWork(u);
    for (let d = 1; d <= 20; d++) if (d !== 5) await write(u, id, d, `${d}日目`);
    expect(await json(u.req("GET", `/api/me/works/${id}/parts/5`))).toEqual({ part: null, prev: 4, next: 6 });
    const { pages } = await json(u.req("GET", `/api/me/works/${id}/glimpses/20`));
    expect(pages).toHaveLength(12);
    expect(pages.at(-1)).toEqual({ day: 19, text: "19日目" });
    const toc = await json(u.req("GET", `/api/me/works/${id}`));
    expect(toc.work.written).toBe(19);
    expect(toc.parts[0]).toEqual({ day: 1, char_count: 3, opening: "1日目", state: "written" });
  });
});

describe("出す・ひっこめる", () => {
  it("画面で見ている版だけを出せる。出した日を空にしても、ひっこめるまで読者の文は残る", async () => {
    const u = await newUser();
    const id = await newWork(u);
    await publish(u, id);
    await write(u, id, 1, "一版");
    await write(u, id, 1, "二版", 1);
    expect((await release(u, id, 1, 1)).status).toBe(409);
    expect((await json(release(u, id, 1, 2))).part).toMatchObject({ released: true, changed: false });
    const seen = async () => (await json(anon().req("GET", `/api/works/${id}/parts/1`))).part?.content;
    // 出してある日は DELETE では消えない
    expect((await u.req("DELETE", `/api/me/works/${id}/parts/1?revision=2`)).status).toBe(409);
    expect((await json(write(u, id, 1, "", 2))).part).toMatchObject({ content: "", released: true, changed: true });
    expect(await seen()).toBe("二版");
    expect((await release(u, id, 1, 3)).status).toBe(409); // 空は出せない
    // 手元が空のままひっこめると白紙に戻る
    expect((await json(u.req("DELETE", `/api/me/works/${id}/parts/1/release`))).part).toBeNull();
    expect(await seen()).toBeUndefined();
    expect((await json(write(u, id, 1, "また書く"))).part.revision).toBe(4);
  });
});

describe("プロフィール", () => {
  it("handle は一意（大文字小文字を区別しない）で、変更できない", async () => {
    const a = await newUser("same_name");
    const b = await newUser(undefined, { profile: false });
    expect((await b.req("PUT", "/api/me/profile", { handle: "SAME_NAME", display_name: "b" })).status).toBe(409);
    expect((await a.req("PUT", "/api/me/profile", { handle: "other_name", display_name: "a" })).status).toBe(400);
  });

  it("プロフィールがないと書けない", async () => {
    const u = await newUser(undefined, { profile: false });
    expect((await u.req("POST", "/api/me/works", { period: "from_today" })).status).toBe(403);
    expect((await json(u.req("GET", "/api/me/"))).profile).toBeNull(); // 末尾スラッシュでも届く
  });
});

it("addDays（補助）", () => expect(addDays("2026-12-31", 1)).toBe("2027-01-01"));
