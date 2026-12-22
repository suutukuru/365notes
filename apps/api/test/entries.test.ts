import { describe, expect, it } from "vitest";
import { anon, commit, newUser } from "./helpers";

function draft(c: Awaited<ReturnType<typeof newUser>>, date: string, body: Record<string, unknown>) {
  return c.req("PUT", `/api/me/drafts/${date}`, {
    writing_direction: "horizontal",
    base_revision: 0,
    base_draft_revision: 0,
    timezone: "Asia/Tokyo",
    ...body,
  });
}

describe("綴じる・下書き", () => {
  it("初期状態は非公開。文字数・方向を保持する", async () => {
    const u = await newUser();
    const r = await commit(u, "2026-01-02", "書き初め𠮷\r\n二行目  ", { writing_direction: "vertical" });
    expect(r.status).toBe(200);
    const { entry } = await r.json<any>();
    expect(entry.visibility).toBe("private");
    expect(entry.writing_direction).toBe("vertical");
    expect(entry.content).toBe("書き初め𠮷\n二行目");
    expect(entry.char_count).toBe(9); // 𠮷 は1字
    expect(entry.revision).toBe(1);
  });

  it("1日1投稿：同じ日に新規でもう一度綴じると 409", async () => {
    const u = await newUser();
    expect((await commit(u, "2026-01-03", "一回目")).status).toBe(200);
    const r = await commit(u, "2026-01-03", "二回目");
    expect(r.status).toBe(409);
    const body = await r.json<any>();
    expect(body.entry.content).toBe("一回目");
  });

  it("編集は revision が一致するときだけ。記録日は変わらない", async () => {
    const u = await newUser();
    const first = (await (await commit(u, "2026-01-04", "はじめ")).json<any>()).entry;
    const ok = await commit(u, "2026-01-04", "書き直し", { base_revision: 1 });
    expect(ok.status).toBe(200);
    const edited = (await ok.json<any>()).entry;
    expect(edited.revision).toBe(2);
    expect(edited.created_at).toBe(first.created_at);
    expect(edited.recorded_date).toBe(first.recorded_date);
    // 古い版をもとにした更新（別端末）は拒否
    const stale = await commit(u, "2026-01-04", "古い端末から", { base_revision: 1 });
    expect(stale.status).toBe(409);
  });

  it("過去の日付に書くと後日記録になる。未来の日付には書けない", async () => {
    const u = await newUser();
    const { entry } = await (await commit(u, "2020-02-29", "昔のこと")).json<any>();
    expect(entry.late).toBe(true);
    expect(entry.recorded_date).not.toBe("2020-02-29");
    expect((await commit(u, "2199-01-01", "未来")).status).toBe(400);
    expect((await commit(u, "2026-02-30", "ない日")).status).toBe(400);
  });

  it("当日の投稿は後日記録にならない", async () => {
    const u = await newUser();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const { entry } = await (await commit(u, today, "今日")).json<any>();
    expect(entry.late).toBe(false);
  });

  it("自動保存は下書きにだけ書かれ、公開中の本文は変わらない", async () => {
    const u = await newUser();
    const reader = await newUser();
    await commit(u, "2026-02-01", "公開している文", { visibility: "public" });
    const d = await draft(u, "2026-02-01", { content: "推敲中の書きかけ", base_revision: 1 });
    expect(d.status).toBe(200);
    const pub = await (await reader.req("GET", `/api/users/${u.handle}/entries/2026-02-01`)).json<any>();
    expect(pub.entry.content).toBe("公開している文");
    const mine = await (await u.req("GET", "/api/me/entries/2026-02-01")).json<any>();
    expect(mine.draft.content).toBe("推敲中の書きかけ");
    // 綴じると下書きは消え、本文に反映される
    await commit(u, "2026-02-01", "推敲した文", { base_revision: 1, base_draft_revision: 1 });
    const after = await (await u.req("GET", "/api/me/entries/2026-02-01")).json<any>();
    expect(after.draft).toBeNull();
    expect(after.entry.content).toBe("推敲した文");
    expect(after.entry.visibility).toBe("public");
  });

  it("下書きの競合：古い draft_revision からの保存は 409 で、サーバの版を返す", async () => {
    const u = await newUser();
    expect((await draft(u, "2026-02-02", { content: "端末A" })).status).toBe(200);
    const b = await draft(u, "2026-02-02", { content: "端末B" }); // B も 0 から
    expect(b.status).toBe(409);
    expect((await b.json<any>()).draft.content).toBe("端末A");
    const a2 = await draft(u, "2026-02-02", { content: "端末A続き", base_draft_revision: 1 });
    expect(a2.status).toBe(200);
    expect((await a2.json<any>()).draft_revision).toBe(2);
  });

  it("カレンダー（本人）は公開・非公開・下書きを区別して返す", async () => {
    const u = await newUser();
    await commit(u, "2026-04-01", "a", { visibility: "public" });
    await commit(u, "2026-04-02", "b");
    await draft(u, "2026-04-03", { content: "c" });
    const cal = await (await u.req("GET", "/api/me/calendar/2026")).json<any>();
    expect(cal.days).toEqual([
      { date: "2026-04-01", visibility: "public" },
      { date: "2026-04-02", visibility: "private" },
    ]);
    expect(cal.drafts).toEqual(["2026-04-03"]);
    const books = await (await u.req("GET", "/api/me/books")).json<any>();
    expect(books.books[0]).toMatchObject({ year: 2026, entries: 2, public_entries: 1 });
  });

  it("文字数の上限と空の投稿", async () => {
    const u = await newUser();
    expect((await commit(u, "2026-01-10", "あ".repeat(20_001))).status).toBe(400);
    expect((await commit(u, "2026-01-10", "  \n ")).status).toBe(400);
  });

  it("削除すると本文と下書きが消える", async () => {
    const u = await newUser();
    await commit(u, "2026-01-11", "消す");
    expect((await u.req("DELETE", "/api/me/entries/2026-01-11")).status).toBe(204);
    const r = await (await u.req("GET", "/api/me/entries/2026-01-11")).json<any>();
    expect(r.entry).toBeNull();
  });

  it("版を指定した削除は、その版のときだけ消える（別端末の新しい本文は消さない）", async () => {
    const u = await newUser();
    await commit(u, "2026-01-12", "一版目");
    await commit(u, "2026-01-12", "二版目", { base_revision: 1 });
    const stale = await u.req("DELETE", "/api/me/entries/2026-01-12?revision=1");
    expect(stale.status).toBe(409);
    expect((await stale.json<any>()).entry.content).toBe("二版目");
    expect((await u.req("DELETE", "/api/me/entries/2026-01-12?revision=2")).status).toBe(204);
    expect((await (await u.req("GET", "/api/me/entries/2026-01-12")).json<any>()).entry).toBeNull();
    // 既に無いものを消しても成功
    expect((await u.req("DELETE", "/api/me/entries/2026-01-12?revision=2")).status).toBe(204);
    // もう一度書くと、版番号は続きから（古い端末の版番号 1・2 と重ならない）
    const again = await (await commit(u, "2026-01-12", "書き直した")).json<any>();
    expect(again.entry.revision).toBe(3);
    expect((await commit(u, "2026-01-12", "古い端末", { base_revision: 1 })).status).toBe(409);
    expect((await u.req("DELETE", "/api/me/entries/2026-01-12?revision=2")).status).toBe(409);
  });
});

describe("本を開く演出の頁", () => {
  it("本人の、その年の指定日より前だけを、最大12日ぶん返す", async () => {
    const u = await newUser();
    const other = await newUser();
    await commit(other, "2026-03-01", "ほかの人の頁", { visibility: "public" });
    await commit(u, "2025-12-31", "去年の頁");
    for (let d = 1; d <= 20; d++) await commit(u, `2026-03-${String(d).padStart(2, "0")}`, `${d}日の頁`);
    const get = async (date: string) => (await (await u.req("GET", `/api/me/glimpses/${date}`)).json<any>()).pages;
    const all = await get("2026-03-20");
    expect(all).toHaveLength(12);
    expect(all.at(-1)).toMatchObject({ date: "2026-03-19", text: "19日の頁" });
    expect((await get("2026-03-03")).map((p: any) => p.text)).toEqual(["1日の頁", "2日の頁"]);
    expect((await anon().req("GET", "/api/me/glimpses/2026-03-20")).status).toBe(401);
  });
});

describe("プロフィール", () => {
  it("handle は一意（大文字小文字を区別しない）で、変更できない", async () => {
    const a = await newUser("same_name");
    const b = await newUser(undefined, { profile: false });
    const r = await b.req("PUT", "/api/me/profile", { handle: "SAME_NAME", display_name: "b" });
    expect(r.status).toBe(409);
    const ch = await a.req("PUT", "/api/me/profile", { handle: "other_name", display_name: "a" });
    expect(ch.status).toBe(400);
  });

  it("プロフィールがないと書けない", async () => {
    const u = await newUser(undefined, { profile: false });
    expect((await commit(u, "2026-01-01", "x")).status).toBe(403);
    const me = await (await u.req("GET", "/api/me")).json<any>();
    expect(me.profile).toBeNull();
  });
});
