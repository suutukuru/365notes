import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { addDays, anon, newUser, newWork, publish, release, tokyoToday, write } from "./helpers";
import { spanDays } from "../src/lib/dates";

const json = async (r: Response | Promise<Response>) => (await r).json<any>();

describe("作品をはじめる", () => {
  it("今日から365日と、1月1日からの一年を選べて、何冊でも同時に書ける", async () => {
    const u = await newUser();
    const today = tokyoToday();
    const year = Number(today.slice(0, 4));
    const a = (await json(u.req("POST", "/api/me/works", { title: "  夜の  話 ", period: "year", writing_direction: "vertical" }))).work;
    expect(a).toMatchObject({ title: "夜の 話", start_date: today, days: 365, visibility: "public", writing_direction: "vertical", written: 0 });
    const b = (await json(u.req("POST", "/api/me/works", { period: "year", start: `${year}-01-01` }))).work;
    const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
    expect(b).toMatchObject({ title: "", start_date: `${year}-01-01`, days: leap ? 366 : 365, writing_direction: "horizontal" });
    expect((await json(u.req("POST", "/api/me/works", { period: "year", start: `${year + 1}-01-01` }))).work.start_date).toBe(`${year + 1}-01-01`);
    expect((await json(u.req("GET", "/api/me/works"))).works).toHaveLength(3);
    // 同じ日に、別々の作品へ書ける
    expect((await write(u, a.id, 1, "一冊目")).status).toBe(200);
    expect((await write(u, b.id, 1, "二冊目")).status).toBe(200);
  });

  it("圏外で始めた作品：同じ鍵で何度送っても一冊のまま。ほかの人が同じ鍵を使っても、別の作品になる", async () => {
    const [u, other] = [await newUser(), await newUser()];
    const body = { title: "圏外の本", period: "week", client_key: "0123456789abcdef0123456789abcdef" };
    const first = await u.req("POST", "/api/me/works", body);
    expect(first.status).toBe(201);
    const { work } = await json(first);
    // 端末側（apps/web/lib/newWorks.ts）と同じ計算
    const me = (await json(u.req("GET", "/api/me"))).user.id;
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${me}:${body.client_key}`)));
    expect(work.id).toBe([...h.subarray(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join(""));
    await write(u, work.id, 1, "書いた文");
    const again = await Promise.all([1, 2].map(() => json(u.req("POST", "/api/me/works", { ...body, title: "ちがう題" }))));
    for (const r of again) expect(r.work).toMatchObject({ id: work.id, title: "圏外の本", written: 1 });
    expect((await json(u.req("GET", "/api/me/works"))).works).toHaveLength(1);
    expect((await json(other.req("POST", "/api/me/works", body))).work.id).not.toBe(work.id);
    expect((await u.req("POST", "/api/me/works", { ...body, client_key: work.id + "x" })).status).toBe(400);
  });

  it("新しい作品は、はじめから公開の設定。それでも「公開する」を押すまでは、あることも見えない", async () => {
    const u = await newUser();
    const seen = async (id: string) => [(await anon().req("GET", `/api/works/${id}`)).status, (await json(anon().req("GET", "/api/works"))).works.some((w: any) => w.id === id)];
    const { id, visibility } = (await json(u.req("POST", "/api/me/works", { title: "基本公開", period: "week" }))).work;
    expect(visibility).toBe("public");
    await write(u, id, 1, "書きかけ");
    expect(await seen(id)).toEqual([404, false]);
    expect((await anon().req("GET", `/api/works/${id}/parts/1`)).status).toBe(404);
    await release(u, id, 1, 1);
    expect(await seen(id)).toEqual([200, true]);
    const own = (await json(u.req("POST", "/api/me/works", { period: "week", visibility: "private" }))).work;
    await write(u, own.id, 1, "自分だけ");
    await release(u, own.id, 1, 1);
    expect(await seen(own.id)).toEqual([404, false]);
    expect((await u.req("POST", "/api/me/works", { period: "week", visibility: "みんな" })).status).toBe(400);
  });

  it("7日・1ヶ月・1年と、はじめの日を選べる", async () => {
    const u = await newUser();
    const make = async (b: unknown) => (await json(u.req("POST", "/api/me/works", b))).work;
    expect(await make({ period: "week" })).toMatchObject({ start_date: tokyoToday(), days: 7 });
    expect(await make({ period: "month", start: "2026-04-10" })).toMatchObject({ start_date: "2026-04-10", days: 30 });
    expect([spanDays("2026-01-31", "month"), spanDays("2026-12-23", "month"), spanDays("2028-02-29", "year"), spanDays("2027-06-01", "year"), spanDays("2026-06-01", "year")]).toEqual([28, 31, 365, 366, 365]);
    // 日付と結びつけた7日の作品は、7日ぶんだけ。のばせば続きが書ける
    const start = addDays(tokyoToday(), -9);
    const w = await make({ period: "week", start, dated: true });
    expect((await write(u, w.id, 7, "七日目")).status).toBe(200);
    expect((await write(u, w.id, 8, "八日目")).status).toBe(400);
    expect((await json(u.req("PUT", `/api/me/works/${w.id}/period`, { period: "month", start }))).work.days).toBeGreaterThan(27);
    expect((await write(u, w.id, 8, "八日目")).status).toBe(200);
    expect((await u.req("PUT", `/api/me/works/${w.id}/period`, { period: "week", start })).status).toBe(409);
  });

  it("おかしな入力は受け付けない", async () => {
    const u = await newUser();
    const post = async (b: unknown) => (await u.req("POST", "/api/me/works", b)).status;
    expect(await post({ period: "いつか" })).toBe(400);
    expect(await post({ period: "year", start: "1999-01-01" })).toBe(400);
    expect(await post({ period: "year", title: "あ".repeat(41) })).toBe(400);
    expect(await post({ period: "year", synopsis: "あ".repeat(401) })).toBe(400);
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
    expect(part).toMatchObject({ day: 2, content: "書き初め𠮷\n二行目", char_count: 8, revision: 1, released: false });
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
    expect(toc.parts[0]).toEqual({ day: 1, char_count: 3, revision: 1, opening: "1日目", headings: [], state: "written" });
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
    await env.DB.prepare(`DELETE FROM profiles WHERE handle LIKE 'guest_%'`).run();
    expect((await u.req("POST", "/api/me/works", { period: "year" })).status).toBe(403);
    expect((await json(u.req("GET", "/api/me/"))).profile).toBeNull(); // 末尾スラッシュでも届く
  });
});

it("addDays（補助）", () => expect(addDays("2026-12-31", 1)).toBe("2027-01-01"));

describe("組みの決まり", () => {
  it("頁の頭の日付は、書き手が刷ると決めた頁だけ読む人に渡る", async () => {
    const u = await newUser();
    const id = await newWork(u);
    for (const d of [1, 2]) {
      await write(u, id, d, "文");
      await release(u, id, d);
    }
    await publish(u, id);
    const read = async (d: number) => (await json(anon().req("GET", `/api/works/${id}/parts/${d}`))).part;
    expect(await read(1)).toMatchObject({ heading: "day", date: null });
    const { part } = await json(u.req("PATCH", `/api/me/works/${id}/parts/1`, { heading: "day_date" }));
    expect(part).toMatchObject({ heading: "day_date", revision: 1, changed: false });
    const start = (await json(u.req("GET", `/api/me/works/${id}`))).work.start_date;
    expect(await read(1)).toMatchObject({ heading: "day_date", date: start });
    expect((await read(2)).date).toBeNull();
    // 作品の決まりを変えると、上書きしていない頁だけが変わる
    await u.req("PATCH", `/api/me/works/${id}`, { heading: "date", indent: false, blank_lines: "paragraph" });
    expect(await read(2)).toMatchObject({ heading: "date", date: addDays(start, 1) });
    expect(await read(1)).toMatchObject({ heading: "day_date" });
    const pub = (await json(anon().req("GET", `/api/works/${id}`))).work;
    expect(pub).toMatchObject({ indent: 0, blank_lines: "paragraph" });
    expect(pub).not.toHaveProperty("start_date");
    await u.req("PATCH", `/api/me/works/${id}/parts/1`, { heading: null });
    expect((await read(1)).heading).toBe("date");

    expect((await u.req("PATCH", `/api/me/works/${id}`, { heading: "x" })).status).toBe(400);
    expect((await u.req("PATCH", `/api/me/works/${id}/parts/1`, { heading: "x" })).status).toBe(400);
    expect((await u.req("PATCH", `/api/me/works/${id}/parts/9`, { heading: "day" })).status).toBe(404);
    expect((await (await newUser()).req("PATCH", `/api/me/works/${id}/parts/1`, { heading: "day" })).status).toBe(404);
  });

  it("字数に、改ページ・空白・ルビの読み・傍点の記号を数えない。改ページだけの頁も消えない", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const count = async (d: number, t: string) => (await json(write(u, id, d, t))).part.char_count;
    expect(await count(1, "　雨。\n[改ページ]\n｜薄荷飴《はっかあめ》と、紫陽花《あじさい》の《《色》》")).toBe(12);
    expect(await count(3, "《《漢字》》《かんじ》")).toBe(7);
    expect(await count(2, "［＃改ページ］")).toBe(0);
    expect((await json(u.req("GET", `/api/me/works/${id}/parts/2`))).part.content).toBe("［＃改ページ］");
  });
});

describe("表紙", () => {
  it("形と色を選べて、公開した作品ではほかの人にも同じに見える。決まった値のほかは受け取らない", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const own = async () => ((await (await u.req("GET", `/api/me/works/${id}`)).json()) as any).work;
    expect((await own()).cover).toBe("");
    expect((await u.req("PATCH", `/api/me/works/${id}`, { cover: "band-fuji" })).status).toBe(200);
    expect((await own()).cover).toBe("band-fuji");
    for (const cover of ["band", "x-ai", "label-red", 1, null, "label-ai;url(https://example.com)"]) expect((await u.req("PATCH", `/api/me/works/${id}`, { cover })).status).toBe(400);
    expect((await (await newUser()).req("PATCH", `/api/me/works/${id}`, { cover: "label-ai" })).status).toBe(404);
    await u.req("PATCH", `/api/me/works/${id}`, { title: "題だけ" });
    expect((await own()).cover).toBe("band-fuji");
    await write(u, id, 2, "二つ目から");
    expect((await own()).first).toBe(2);
    await release(u, id, 2);
    await publish(u, id);
    expect(((await (await anon().req("GET", `/api/works/${id}`)).json()) as any).work.cover).toBe("band-fuji");
  });
});

describe("公開中の文に書き足す", () => {
  it("たくさん書き足して公開すると本棚の前へ出る。小さな直しでは動かない", async () => {
    const u = await newUser();
    const id = await newWork(u, { dated: false });
    const at = async () => (await env.DB.prepare(`SELECT released_new AS t FROM works WHERE id = ?`).bind(id).first<{ t: string }>())!.t;
    const day = async () => (await u.req("GET", `/api/me/works/${id}`)).json() as any;
    await write(u, id, 1, "雨の朝だった。");
    await release(u, id, 1);
    const old = "2020-01-01T00:00:00.000Z";
    const put = async (content: string) => {
      const { part } = (await (await u.req("GET", `/api/me/works/${id}/parts/1`)).json()) as any;
      expect((await u.req("PUT", `/api/me/works/${id}/parts/1`, { content, base_revision: part.revision })).status).toBe(200);
    };
    await env.DB.batch([env.DB.prepare(`UPDATE parts SET released_at = ? WHERE work_id = ?`).bind(old, id), env.DB.prepare(`UPDATE works SET released_new = ? WHERE id = ?`).bind(old, id)]);
    await put("雨の朝だった。窓。");
    expect((await release(u, id, 1, 2)).status).toBe(200);
    expect(await at()).toBe(old);
    await put("雨の朝だった。窓。" + "あ".repeat(120));
    expect((await day()).work.last_chars).toBe(129);
    expect((await release(u, id, 1, 3)).status).toBe(200);
    expect(await at()).not.toBe(old);
  });
});
