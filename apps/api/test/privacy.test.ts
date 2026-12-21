import { describe, expect, it } from "vitest";
import { anon, commit, newUser } from "./helpers";

/**
 * 非公開投稿は、本文だけでなく「存在」そのものが他人に推測できてはならない。
 */
describe("非公開投稿は他人から一切見えない", () => {
  async function setup() {
    const author = await newUser();
    const reader = await newUser();
    // 2025年：非公開のみ / 2026年：公開と非公開が混在
    expect((await commit(author, "2025-05-05", "去年のひみつ")).status).toBe(200);
    expect((await commit(author, "2026-03-01", "ひらいた一日", { visibility: "public" })).status).toBe(200);
    expect((await commit(author, "2026-03-02", "とじた一日")).status).toBe(200);
    expect((await commit(author, "2026-03-03", "またひらいた一日", { visibility: "public" })).status).toBe(200);
    // 下書きだけの日
    await author.req("PUT", "/api/me/drafts/2026-03-04", {
      content: "書きかけ",
      writing_direction: "horizontal",
      base_revision: 0,
      base_draft_revision: 0,
    });
    return { author, reader };
  }

  for (const who of ["他のユーザー", "未ログイン", "本人"] as const) {
    it(`${who}：公開 API には公開投稿しか現れない`, async () => {
      const { author, reader } = await setup();
      const viewer = who === "他のユーザー" ? reader : who === "未ログイン" ? anon() : author;

      // 本棚：非公開しかない 2025 年は出ない
      const u = await (await viewer.req("GET", `/api/users/${author.handle}`)).json<any>();
      expect(u.books).toEqual([{ year: 2026, entries: 2 }]);

      // カレンダー：公開の日付だけ。下書きも出ない
      const cal = await (await viewer.req("GET", `/api/users/${author.handle}/calendar/2026`)).json<any>();
      expect(cal.days).toEqual(["2026-03-01", "2026-03-03"]);
      const cal25 = await (await viewer.req("GET", `/api/users/${author.handle}/calendar/2025`)).json<any>();
      expect(cal25.days).toEqual([]);

      // 最近の投稿：公開だけ、新しい順
      const recent = await (await viewer.req("GET", `/api/users/${author.handle}/recent`)).json<any>();
      expect(recent.entries.map((e: any) => e.date)).toEqual(["2026-03-03", "2026-03-01"]);

      // 前後：非公開の 3/2 を飛ばして辿る
      const e1 = await (await viewer.req("GET", `/api/users/${author.handle}/entries/2026-03-01`)).json<any>();
      expect(e1.prev).toBeNull(); // 2025-05-05（非公開）は前に出ない
      expect(e1.next).toBe("2026-03-03");
      const e3 = await (await viewer.req("GET", `/api/users/${author.handle}/entries/2026-03-03`)).json<any>();
      expect(e3.prev).toBe("2026-03-01");
    });
  }

  it("非公開・下書きのみ・存在しない日は、まったく同じ 404 を返す", async () => {
    const { author, reader } = await setup();
    const responses = await Promise.all(
      ["2026-03-02", "2026-03-04", "2026-03-05", "2025-05-05"].map((d) =>
        reader.req("GET", `/api/users/${author.handle}/entries/${d}`),
      ),
    );
    const bodies = await Promise.all(responses.map((r) => r.text()));
    for (const r of responses) expect(r.status).toBe(404);
    expect(new Set(bodies).size).toBe(1);
    // 存在しないユーザーとも同じ
    const none = await reader.req("GET", `/api/users/nobody_here/entries/2026-03-02`);
    expect(none.status).toBe(404);
    expect(await none.text()).toBe(bodies[0]);
  });

  it("公開の応答は許可したフィールドだけを返す", async () => {
    const { author, reader } = await setup();
    const e = await (await reader.req("GET", `/api/users/${author.handle}/entries/2026-03-01`)).json<any>();
    expect(Object.keys(e.entry).sort()).toEqual(
      ["author", "char_count", "content", "date", "recorded_date", "writing_direction"].sort(),
    );
    expect(Object.keys(e.entry.author).sort()).toEqual(["display_name", "handle"]);
  });

  it("同じ日・ランダムにも非公開は現れない", async () => {
    const { author, reader } = await setup();
    const day = await (await reader.req("GET", "/api/days/2026-03-02")).json<any>();
    expect(day.entries.filter((e: any) => e.author.handle === author.handle)).toEqual([]);
    const day1 = await (await reader.req("GET", "/api/days/2026-03-01")).json<any>();
    expect(day1.entries.some((e: any) => e.author.handle === author.handle)).toBe(true);

    for (let i = 0; i < 30; i++) {
      const r = await (await reader.req("GET", "/api/random")).json<any>();
      if (r.entry?.author.handle === author.handle) {
        expect(["2026-03-01", "2026-03-03"]).toContain(r.entry.date);
      }
    }
  });

  it("とじると即座に見えなくなる。ひらくと見える", async () => {
    const { author, reader } = await setup();
    const path = `/api/users/${author.handle}/entries/2026-03-01`;
    expect((await reader.req("GET", path)).status).toBe(200);
    const p = await author.req("PATCH", "/api/me/entries/2026-03-01/visibility", { visibility: "private" });
    expect(p.status).toBe(200);
    expect((await reader.req("GET", path)).status).toBe(404);
    await author.req("PATCH", "/api/me/entries/2026-03-02/visibility", { visibility: "public" });
    expect((await reader.req("GET", `/api/users/${author.handle}/entries/2026-03-02`)).status).toBe(200);
  });

  it("他人の /api/me は自分のデータしか返さない（他人の日記を書き換えられない）", async () => {
    const { author, reader } = await setup();
    const mine = await (await reader.req("GET", "/api/me/entries/2026-03-02")).json<any>();
    expect(mine.entry).toBeNull();
    expect(mine.draft).toBeNull();
    const cal = await (await reader.req("GET", "/api/me/calendar/2026")).json<any>();
    expect(cal.days).toEqual([]);
    // reader が同じ日付に書いても author の投稿は変わらない
    await commit(reader, "2026-03-02", "わたしの日");
    const a = await (await author.req("GET", "/api/me/entries/2026-03-02")).json<any>();
    expect(a.entry.content).toBe("とじた一日");
  });

  it("未ログインでは /api/me に触れない", async () => {
    const a = anon();
    expect((await a.req("GET", "/api/me/calendar/2026")).status).toBe(401);
    expect((await a.req("PUT", "/api/me/entries/2026-03-01", { content: "x" })).status).toBe(401);
  });

  it("別オリジンからの書き込みは拒否する", async () => {
    const { author } = await setup();
    const { SELF } = await import("cloudflare:test");
    const r = await SELF.fetch("http://localhost:3000/api/me/entries/2026-03-01/visibility", {
      method: "PATCH",
      headers: { Origin: "https://evil.example", Cookie: author.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ visibility: "private" }),
    });
    expect(r.status).toBe(403);
  });

  it("API の応答はキャッシュさせない", async () => {
    const { author } = await setup();
    const r = await anon().req("GET", `/api/users/${author.handle}`);
    expect(r.headers.get("Cache-Control")).toContain("no-store");
  });
});
