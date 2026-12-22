import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { anon, newUser, newWork, publish, release, write } from "./helpers";

const json = async (r: Response | Promise<Response>) => (await r).json<any>();
const uidOf = async (u: any) => (await json(u.req("GET", "/api/me"))).user.id as string;
async function shown(text = "公開した文") {
  const u = await newUser();
  const id = await newWork(u, { title: "見える本" });
  await write(u, id, 1, text);
  await write(u, id, 2, "公開していない文");
  await publish(u, id);
  await release(u, id, 1);
  return { u, id };
}
/** 管理者にする（環境変数の代わり） */
async function admin() {
  const a = await newUser();
  (env as any).ADMIN_USER_IDS = `x, ${await uidOf(a)}`;
  return a;
}

describe("通報", () => {
  it("見える作品だけを知らせられ、見えない作品は存在しない作品と同じ", async () => {
    const { u, id } = await shown();
    const r = await newUser();
    const send = (c: any, w: string, b: object = {}) => c.req("PUT", `/api/me/reports/${w}`, { reason: "rights", ...b });
    expect((await send(anon(), id)).status).toBe(401);
    expect((await send(u, id)).status).toBe(400);
    expect((await send(r, id, { reason: "嫌い" })).status).toBe(400);
    expect((await send(r, id, { note: "あ".repeat(401) })).status).toBe(400);
    const none = await send(r, "nothing");
    for (const [w, b] of [[id, { day: 2 }], [await newWork(u), {}]] as const) {
      const x = await send(r, w, b);
      expect([x.status, await x.text()]).toEqual([404, await none.clone().text()]);
    }
    expect((await send(r, id, { day: 1, note: "一度目" })).status).toBe(204);
    expect((await send(r, id, { note: "二度目" })).status).toBe(204);
    const rows = (await env.DB.prepare(`SELECT day, note FROM reports WHERE work_id = ?`).bind(id).all()).results;
    expect(rows).toEqual([{ day: null, note: "二度目" }]);
    // 書き手には知らせない
    expect(JSON.stringify(await json(u.req("GET", `/api/me/works/${id}`)))).not.toContain("二度目");
  });
});

describe("管理", () => {
  it("管理者でなければ、存在しない URL と同じ", async () => {
    const { u, id } = await shown();
    await admin();
    const none = await (await u.req("GET", "/api/nothing")).text();
    for (const c of [u, anon()])
      for (const [m, p] of [["GET", "works"], ["GET", `works/${id}`], ["GET", `works/${id}/parts/1`], ["PUT", `works/${id}/suspension`], ["DELETE", `works/${id}/suspension`], ["DELETE", `works/${id}/reports`]] as const) {
        const r = await c.req(m, `/api/admin/${p}`);
        expect([r.status, await r.text()]).toEqual([404, none]);
      }
    expect(await json(u.req("GET", "/api/me"))).not.toHaveProperty("admin");
  });

  it("通報された作品の公開した文だけが見え、公開を止める・戻すができる", async () => {
    const { u, id } = await shown();
    const a = await admin();
    const r = await newUser();
    expect((await json(a.req("GET", "/api/me"))).admin).toBe(true);
    const find = async () => (await json(a.req("GET", "/api/admin/works"))).works.find((w: any) => w.id === id);
    // 通報のない作品には手を出せない
    expect(await find()).toBeUndefined();
    expect((await a.req("PUT", `/api/admin/works/${id}/suspension`)).status).toBe(404);
    await r.req("PUT", `/api/me/reports/${id}`, { reason: "harassment", day: 1, note: "困っています" });
    const w = await find();
    expect(w.reports).toMatchObject([{ day: 1, reason: "harassment", note: "困っています" }]);
    expect(JSON.stringify(w)).not.toContain(await uidOf(r));
    await write(u, id, 1, "まだ公開していない直し", 1);
    expect((await json(a.req("GET", `/api/admin/works/${id}`))).parts.map((p: any) => p.day)).toEqual([1]);
    expect((await json(a.req("GET", `/api/admin/works/${id}/parts/1`))).part.content).toBe("公開した文");
    expect((await a.req("GET", `/api/admin/works/${id}/parts/2`)).status).toBe(404);

    expect((await a.req("PUT", `/api/admin/works/${id}/suspension`)).status).toBe(204);
    const gone = async () => [
      (await r.req("GET", `/api/works/${id}`)).status,
      (await r.req("GET", `/api/works/${id}/parts/1`)).status,
      (await r.req("PUT", `/api/me/cheers/${id}`)).status,
      (await json(r.req("GET", `/api/users/${u.handle}`))).works.length,
      (await json(r.req("GET", "/api/works"))).works.some((x: any) => x.id === id),
    ];
    expect(await gone()).toEqual([404, 404, 404, 0, false]);
    // 書き手が公開し直しても出ない。文は手元に残り、書き続けられる
    await publish(u, id, "private");
    expect((await a.req("GET", `/api/admin/works/${id}/parts/1`)).status).toBe(404);
    await publish(u, id);
    await release(u, id, 1, 2);
    expect(await gone()).toEqual([404, 404, 404, 0, false]);
    expect((await json(u.req("GET", `/api/me/works/${id}`))).work).toMatchObject({ suspended: 1, visibility: "public" });
    expect((await find()).reports).toEqual([]);

    expect((await a.req("DELETE", `/api/admin/works/${id}/suspension`)).status).toBe(204);
    expect((await r.req("GET", `/api/works/${id}`)).status).toBe(200);
    // 問題なし
    await r.req("PUT", `/api/me/reports/${id}`, { reason: "other" });
    await a.req("DELETE", `/api/admin/works/${id}/reports`);
    expect(await find()).toBeUndefined();
    // 書き手が非公開にしたら、管理者にも見えない
    await r.req("PUT", `/api/me/reports/${id}`, { reason: "other" });
    await publish(u, id, "private");
    expect(await find()).toBeUndefined();
    expect((await json(a.req("GET", `/api/admin/works/${id}`))).parts).toEqual([]);
  });
});

describe("退会", () => {
  it("登録も書いたものもすべて消え、ほかの人のものは残る", async () => {
    const { u, id } = await shown();
    const other = await shown();
    await write(u, id, 1, "書き直し", 1);
    await u.req("PUT", `/api/me/cheers/${other.id}`);
    await u.req("PUT", `/api/me/reports/${other.id}`, { reason: "spam" });
    await other.u.req("PUT", `/api/me/cheers/${id}`);
    await other.u.req("PUT", `/api/me/reports/${id}`, { reason: "spam" });
    const uid = await uidOf(u);
    expect((await u.req("DELETE", "/api/me", {})).status).toBe(400);
    expect((await u.req("DELETE", "/api/me", { confirm: true })).status).toBe(204);
    expect((await u.req("GET", "/api/me")).status).toBe(401);
    expect((await anon().req("GET", `/api/works/${id}`)).status).toBe(404);
    expect((await anon().req("GET", `/api/users/${u.handle}`)).status).toBe(404);
    const tables = (await env.DB.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' AND name <> 'd1_migrations'`).all<any>()).results;
    for (const { name } of tables) {
      const text = JSON.stringify((await env.DB.prepare(`SELECT * FROM "${name}"`).all()).results);
      for (const trace of [uid, id, u.handle]) expect([name, text.includes(trace)]).toEqual([name, false]);
    }
    expect((await other.u.req("GET", `/api/works/${other.id}`)).status).toBe(200);
    // 同じユーザーIDは、ほかの人が取れない
    const next = await newUser(undefined, { profile: false });
    expect((await next.req("PUT", "/api/me/profile", { handle: u.handle, display_name: "にせもの" })).status).toBe(409);
  });
});
