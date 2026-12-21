import { describe, expect, it } from "vitest";
import { commit, newUser } from "./helpers";

/** API セキュリティレビューで見つかった問題の再発防止 */
describe("レビュー指摘の再発防止", () => {
  it("とじた投稿を、古い端末からの保存で再びひらけない", async () => {
    const u = await newUser();
    const reader = await newUser();
    await commit(u, "2026-05-01", "公開", { visibility: "public" });
    await u.req("PATCH", "/api/me/entries/2026-05-01/visibility", { visibility: "private" });
    // 既存投稿の更新で visibility は指定できない
    const r = await commit(u, "2026-05-01", "古い端末", { base_revision: 1, visibility: "public" });
    expect(r.status).toBe(400);
    // 本文だけの更新では公開設定は変わらない
    expect((await commit(u, "2026-05-01", "古い端末", { base_revision: 1 })).status).toBe(200);
    expect((await reader.req("GET", `/api/users/${u.handle}/entries/2026-05-01`)).status).toBe(404);
  });

  it("結合文字の連続で文字数上限をすり抜けられない", async () => {
    const u = await newUser();
    const r = await commit(u, "2026-05-02", "a" + "\u0301".repeat(100_000));
    expect([400, 413]).toContain(r.status);
  });

  it("長い空白の連続でも正規化が速い", async () => {
    const u = await newUser();
    const t = Date.now();
    const r = await commit(u, "2026-05-03", " ".repeat(19_000) + "x" + " ".repeat(60_000));
    expect(r.status).toBe(200);
    expect(Date.now() - t).toBeLessThan(2000);
  });

  it("綴じても、別端末で書き進めた新しい下書きは消さない", async () => {
    const u = await newUser();
    await commit(u, "2026-05-04", "はじめ");
    const d = (rev: number, content: string) =>
      u.req("PUT", "/api/me/drafts/2026-05-04", {
        content,
        writing_direction: "horizontal",
        base_revision: 1,
        base_draft_revision: rev,
      });
    expect((await d(0, "A の書きかけ")).status).toBe(200); // draft_revision 1
    expect((await d(1, "B が続きを書いた")).status).toBe(200); // draft_revision 2
    // A は draft_revision 1 をもとに綴じる
    const r = await commit(u, "2026-05-04", "A が綴じた", { base_revision: 1, base_draft_revision: 1 });
    expect(r.status).toBe(200);
    const after = await (await u.req("GET", "/api/me/entries/2026-05-04")).json<any>();
    expect(after.entry.content).toBe("A が綴じた");
    expect(after.draft.content).toBe("B が続きを書いた");
    // 一致する版で綴じれば下書きは消える
    await commit(u, "2026-05-04", "B が綴じた", { base_revision: 2, base_draft_revision: 2 });
    const done = await (await u.req("GET", "/api/me/entries/2026-05-04")).json<any>();
    expect(done.draft).toBeNull();
  });

  it("綴じるのが競合で失敗したら下書きは残る", async () => {
    const u = await newUser();
    await commit(u, "2026-05-05", "はじめ");
    await commit(u, "2026-05-05", "別端末で更新", { base_revision: 1 });
    await u.req("PUT", "/api/me/drafts/2026-05-05", {
      content: "書きかけ",
      writing_direction: "horizontal",
      base_revision: 1,
      base_draft_revision: 0,
    });
    const r = await commit(u, "2026-05-05", "古い版から", { base_revision: 1, base_draft_revision: 1 });
    expect(r.status).toBe(409);
    const after = await (await u.req("GET", "/api/me/entries/2026-05-05")).json<any>();
    expect(after.draft.content).toBe("書きかけ");
  });

  it("タイムゾーンを送っても記録日は操作できず、明後日には書けない", async () => {
    const u = await newUser();
    const tokyoToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());
    const r = await commit(u, tokyoToday, "今日", { timezone: "Pacific/Kiritimati" });
    expect((await r.json<any>()).entry.recorded_date).toBe(tokyoToday);
    const d = new Date(Date.now() + 2 * 86400_000);
    const dayAfter = new Intl.DateTimeFormat("en-CA", { timeZone: "Etc/GMT-14" }).format(d);
    expect((await commit(u, dayAfter, "未来")).status).toBe(400);
  });

  it("末尾スラッシュでも /api/me に届く", async () => {
    const u = await newUser();
    expect((await u.req("GET", "/api/me/")).status).toBe(200);
  });
});
