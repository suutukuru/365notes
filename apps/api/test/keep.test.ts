import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { anon, newUser, newWork, publish, release, write } from "./helpers";

const json = async (r: Response | Promise<Response>) => (await r).json<any>();
/** 最後の保存を n 分前にずらす */
const age = (id: string, n: number) =>
  env.DB.prepare(`UPDATE parts SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, ?) WHERE work_id = ?`).bind(`-${n} minutes`, id).run();
const versions = async (u: any, id: string, day = 1) => (await json(u.req("GET", `/api/me/works/${id}/parts/${day}/versions`))).versions as any[];

describe("前の文", () => {
  it("続けて書いているあいだは残しすぎず、間があいたら・大きく減ったら残す", async () => {
    const u = await newUser();
    const id = await newWork(u);
    const long = "あ".repeat(200);
    await write(u, id, 1, long);
    await write(u, id, 1, `${long}い`, 1); // はじめの一つ
    await write(u, id, 1, `${long}いう`, 2); // すぐあとなので残さない
    expect((await versions(u, id)).map((v) => v.revision)).toEqual([1]);
    await age(id, 30);
    await write(u, id, 1, `${long}いうえ`, 3); // 間があいた
    expect((await versions(u, id)).map((v) => v.revision)).toEqual([3, 1]);
    await write(u, id, 1, "短い", 4); // まちがって消した
    const vs = await versions(u, id);
    expect(vs.map((v) => v.revision)).toEqual([4, 3, 1]);
    const { version } = await json(u.req("GET", `/api/me/works/${id}/parts/1/versions/4`));
    expect(version.content).toBe(`${long}いうえ`);
    // 戻すとき（keep）は、いまの文も必ず残す
    await u.req("PUT", `/api/me/works/${id}/parts/1`, { content: version.content, base_revision: 5, keep: true });
    expect((await versions(u, id))[0]).toMatchObject({ revision: 5, opening: "短い" });
    // 版が違って保存できなかったときは残さない
    expect((await u.req("PUT", `/api/me/works/${id}/parts/1`, { content: "x", base_revision: 2, keep: true })).status).toBe(409);
    expect(await versions(u, id)).toHaveLength(4);
  });

  it("白紙に戻しても残り、作品を消せば消える。ほかの人には見えない", async () => {
    const u = await newUser();
    const id = await newWork(u);
    await write(u, id, 1, "消した文");
    expect((await u.req("DELETE", `/api/me/works/${id}/parts/1?revision=1`)).status).toBe(204);
    expect(await versions(u, id)).toMatchObject([{ revision: 1, opening: "消した文" }]);
    await write(u, id, 1, "公開した文");
    await publish(u, id);
    await release(u, id, 1, 2);
    const other = await newUser();
    for (const p of [`parts/1/versions`, `parts/1/versions/1`, "export"]) {
      const hidden = await other.req("GET", `/api/me/works/${id}/${p}`);
      const none = await other.req("GET", `/api/me/works/nothing/${p}`);
      expect([hidden.status, await hidden.text()]).toEqual([404, await none.text()]);
      expect((await anon().req("GET", `/api/me/works/${id}/${p}`)).status).toBe(401);
    }
    expect((await other.req("POST", `/api/me/works/${id}/restore`, { parts: [{ day: 2, content: "x" }] })).status).toBe(404);
    expect(JSON.stringify(await json(other.req("GET", `/api/works/${id}/parts/1`)))).not.toContain("消した文");
    await u.req("DELETE", `/api/me/works/${id}`);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM part_versions WHERE work_id = ?").bind(id).first<any>()).n).toBe(0);
  });
});

describe("書き出しと復元", () => {
  it("新しい作品として、非公開で戻る。いまある作品は変わらない", async () => {
    const u = await newUser();
    const id = await newWork(u, { title: "元の本", writing_direction: "vertical" });
    await write(u, id, 1, "一日目");
    await write(u, id, 3, "三日目");
    await publish(u, id);
    await release(u, id, 1);
    await u.req("PATCH", `/api/me/works/${id}/parts/3`, { heading: "date" });
    const out = await json(u.req("GET", `/api/me/works/${id}/export`));
    expect(out.parts).toHaveLength(2);
    const r = await u.req("POST", "/api/me/works/restore", { ...out.work, indent: !!out.work.indent, dated: !!out.work.dated });
    expect(r.status).toBe(201);
    const copy = (await json(r)).work;
    expect(copy).toMatchObject({ title: "元の本", start_date: out.work.start_date, visibility: "private", writing_direction: "vertical" });
    expect(copy.id).not.toBe(id);
    expect(await json(u.req("POST", `/api/me/works/${copy.id}/restore`, { parts: out.parts }))).toEqual({ restored: 2 });
    const back = await json(u.req("GET", `/api/me/works/${copy.id}/export`));
    expect(back.parts.map((p: any) => [p.day, p.content, p.released, p.heading])).toEqual([[1, "一日目", false, null], [3, "三日目", false, "date"]]);
    // もう一度送っても、いまの文は上書きしない
    await u.req("POST", `/api/me/works/${copy.id}/restore`, { parts: [{ day: 1, content: "上書き" }] });
    expect((await json(u.req("GET", `/api/me/works/${copy.id}/parts/1`))).part.content).toBe("一日目");
    expect((await json(u.req("GET", `/api/me/works/${id}`))).work).toMatchObject({ visibility: "public", released: 1 });
  });

  it("おかしなファイルは受け付けない", async () => {
    const u = await newUser();
    const ok = { title: "題", start_date: "2026-01-01", days: 365, writing_direction: "vertical", heading: "day", blank_lines: "literal", indent: true };
    const post = async (b: unknown) => (await u.req("POST", "/api/me/works/restore", b)).status;
    expect(await post(ok)).toBe(201);
    for (const bad of [{ start_date: "2026-02-31" }, { start_date: "9999-01-01" }, { start_date: 5 }, { days: 10000 }, { heading: "x" }, { writing_direction: null }, { title: "あ".repeat(41) }])
      expect(await post({ ...ok, ...bad })).toBe(400);
    const id = await newWork(u);
    const parts = async (p: unknown) => (await u.req("POST", `/api/me/works/${id}/restore`, { parts: p })).status;
    for (const bad of [null, [], [null], [{ day: 0, content: "x" }], [{ day: 1.5, content: "x" }], [{ day: 300, content: "未来" }], [{ day: 1, content: 1 }], [{ day: 1, content: "あ".repeat(20001) }]]) expect(await parts(bad)).toBe(400);
  });
});
