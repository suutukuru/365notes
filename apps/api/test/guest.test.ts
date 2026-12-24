import { env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { addKey, anon, byCode, newGuest, newUser, newWork, publish, release, write, type Client } from "./helpers";

const json = async (r: Response) => (await r.json()) as any;
const me = async (c: Client) => json(await c.req("GET", "/api/me"));
const expire = (id: string) => env.DB.prepare(`UPDATE session SET "expiresAt" = '2020-01-01T00:00:00.000Z' WHERE "userId" = ?`).bind(id).run();
const refused = async (r: Response, error: string, status = 403) => expect([r.status, (await json(r)).error]).toEqual([status, error]);

describe("ゲスト", () => {
  it("登録せずに書けて、書き出せる。名前もメールアドレスも持たない", async () => {
    const g = await newGuest();
    const id = await newWork(g);
    expect((await write(g, id, 1, "はじめの一文")).status).toBe(200);
    expect((await g.req("GET", `/api/me/works/${id}/export`)).status).toBe(200);
    expect(await me(g)).toMatchObject({ guest: true, named: false, recovery: false });
    expect((await me(g)).user).not.toHaveProperty("email");
  });

  it("公開・楽しみにする・通報・名前を決めることは、サーバーが断る", async () => {
    const [g, a] = [await newGuest(), await newUser()];
    const [mine, theirs] = [await newWork(g), await newWork(a)];
    await write(g, mine, 1, "文");
    await write(a, theirs, 1, "公開の文");
    await release(a, theirs, 1);
    await publish(a, theirs);
    await refused(await g.req("PATCH", `/api/me/works/${mine}`, { visibility: "public" }), "registration_required");
    await refused(await g.req("POST", `/api/me/works/${mine}/release`, { parts: [{ day: 1, revision: 1 }] }), "registration_required");
    await refused(await g.req("POST", `/api/me/works/${mine}/parts/1/release`, { revision: 1 }), "registration_required");
    await refused(await g.req("PUT", `/api/me/cheers/${theirs}`), "registration_required");
    await refused(await g.req("PUT", `/api/me/reports/${theirs}`, { reason: "spam" }), "registration_required");
    await refused(await g.req("PUT", "/api/me/profile", { handle: "wanted", display_name: "名" }), "registration_required");
    await refused(await g.req("POST", "/api/me/recovery"), "registration_required");
    expect((await anon().req("GET", `/api/works/${mine}`)).status).toBe(404);
    expect((await g.req("GET", `/api/works/${theirs}`)).status).toBe(200);
  });

  it("登録すると、書いた本がそのまま自分のものになる。名前を決めるまでは公開できない", async () => {
    const g = await newGuest();
    const id = await newWork(g);
    await write(g, id, 1, "ゲストの文");
    await addKey(g.id);
    expect(await me(g)).toMatchObject({ guest: false, named: false });
    await refused(await g.req("PATCH", `/api/me/works/${id}`, { visibility: "public" }), "name_required");
    await refused(await g.req("PUT", "/api/me/profile", { handle: "guest_abc", display_name: "名" }), "invalid_handle", 400);
    const other = await newUser();
    await refused(await g.req("PUT", "/api/me/profile", { handle: other.handle, display_name: "名" }), "handle_taken", 409);
    expect((await g.req("PUT", "/api/me/profile", { handle: "was_guest", display_name: "元ゲスト" })).status).toBe(200);
    await refused(await g.req("PUT", "/api/me/profile", { handle: "again", display_name: "名" }), "handle_immutable", 400);
    await release(g, id, 1);
    await publish(g, id);
    expect((await json(await anon().req("GET", `/api/works/${id}`))).work.author).toEqual({ handle: "was_guest", display_name: "元ゲスト" });
  });

  it("仮のユーザーIDのページは、存在しないのと同じ", async () => {
    const g = await newGuest();
    const { handle } = (await me(g)).profile;
    expect((await anon().req("GET", `/api/users/${handle}`)).status).toBe(404);
  });

  it("接続元のアドレスとブラウザの種類を残さない", async () => {
    const res = await anon().req("POST", "/api/auth/guest", {});
    expect(res.status).toBe(200);
    // 書く画面をすぐ開けるように、GET /api/me と同じものが付く
    const { me: given } = await json(res.clone());
    const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    expect(await json(await SELF.fetch("http://localhost:3000/api/me", { headers: { Cookie: cookie } }))).toEqual(given);
    const { results } = await env.DB.prepare(`SELECT "ipAddress" AS ip, "userAgent" AS ua FROM session`).all<any>();
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => !r.ip && !r.ua)).toBe(true);
  });

  it("メールアドレスとパスワードでは登録できない", async () => {
    const r = await anon().req("POST", "/api/auth/sign-up/email", { email: "a@example.com", password: "password-1234", name: "a" });
    expect(r.ok).toBe(false);
  });
});

describe("復旧コード", () => {
  it("控えたコードで入れる。打ちまちがえやすい字と区切りは直して読む", async () => {
    const u = await newUser();
    const { code } = await json(await u.req("POST", "/api/me/recovery"));
    expect(code).toMatch(/^([0-9A-Z]{4}-){4}[0-9A-Z]{4}$/);
    expect((await me(u)).recovery).toBe(false);
    expect((await u.req("PUT", "/api/me/recovery", { code })).status).toBe(204);
    expect((await me(u)).recovery).toBe(true);
    const again = await byCode(` ${code.toLowerCase().replace(/-/g, "　").replace(/0/g, "o").replace(/1/g, "l")}`);
    expect((await me(again)).profile.handle).toBe(u.handle);
  });

  it("もとのコードは残さない", async () => {
    const u = await newUser();
    const { code } = await json(await u.req("POST", "/api/me/recovery"));
    const rows = JSON.stringify((await env.DB.prepare(`SELECT * FROM recovery_codes`).all()).results);
    expect(rows).not.toContain(code);
    expect(rows).not.toContain(code.replace(/-/g, ""));
  });

  it("作り直しても、控えたと確かめるまでは前のコードが使える。確かめると使えなくなる", async () => {
    const u = await newUser();
    const { code: first } = await json(await u.req("POST", "/api/me/recovery"));
    await u.req("PUT", "/api/me/recovery", { code: first });
    const { code: second } = await json(await u.req("POST", "/api/me/recovery"));
    await byCode(first);
    await u.req("PUT", "/api/me/recovery", { code: second });
    expect((await anon().req("POST", "/api/auth/recovery/sign-in", { code: first })).status).toBe(401);
    await byCode(second);
  });

  it("まちがったコード・ほかの人のコードは使えない", async () => {
    const [a, b] = [await newUser(), await newUser()];
    const { code } = await json(await a.req("POST", "/api/me/recovery"));
    expect((await b.req("PUT", "/api/me/recovery", { code })).status).toBe(400);
    for (const bad of ["", "0000-0000-0000-0000-0000", "短い", null, { a: 1 }]) expect((await anon().req("POST", "/api/auth/recovery/sign-in", { code: bad })).status).toBe(401);
  });

  it("時間のたったログインでは、コードを作れず、鍵も足せない。ゲストの一つ目の鍵は足せる", async () => {
    const [u, g] = [await newUser(), await newGuest()];
    await env.DB.prepare(`UPDATE session SET "createdAt" = '2026-01-01T00:00:00.000Z'`).run();
    await refused(await u.req("POST", "/api/me/recovery"), "not_fresh");
    expect((await u.req("GET", "/api/auth/passkey/generate-register-options")).status).toBe(403);
    expect((await g.req("GET", "/api/auth/passkey/generate-register-options")).status).toBe(200);
    expect((await anon().req("GET", "/api/auth/passkey/generate-register-options")).status).toBe(401);
  });

  it("ゲストのまま前の登録で入ると、書いた本が移る。登録した人どうしでは移らない", async () => {
    const u = await newUser();
    const { code } = await json(await u.req("POST", "/api/me/recovery"));
    const g = await newGuest();
    const [id, blank] = [await newWork(g), await newWork(g)];
    await write(g, id, 1, "旅先で書いた文");
    const back = await byCode(code, g);
    const ids = (await json(await back.req("GET", "/api/me/works"))).works.map((w: any) => w.id);
    expect(ids).toContain(id);
    expect(ids).not.toContain(blank);
    expect((await g.req("GET", "/api/me")).status).toBe(401);
    const v = await newUser();
    const theirs = await newWork(v);
    await write(v, theirs, 1, "別の人の文");
    const c = await byCode(code, v);
    expect((await json(await c.req("GET", "/api/me/works"))).works.map((w: any) => w.id)).not.toContain(theirs);
    expect((await v.req("GET", `/api/me/works/${theirs}`)).status).toBe(200);
  });
});

describe("鍵を消す", () => {
  it("最後の一つは消せない。消すと、ほかの端末のログインも切れる", async () => {
    const u = await newUser();
    const id = (await me(u)).user.id;
    const { code } = await json(await u.req("POST", "/api/me/recovery"));
    const other = await byCode(code);
    const only = (await env.DB.prepare(`SELECT id FROM passkey WHERE "userId" = ?`).bind(id).first<any>()).id;
    expect((await u.req("POST", "/api/auth/passkey/delete-passkey", { id: only })).status).toBe(400);
    expect((await other.req("GET", "/api/me")).status).toBe(200);
    await addKey(id);
    const v = await newUser();
    await addKey((await me(v)).user.id);
    expect((await v.req("POST", "/api/auth/passkey/delete-passkey", { id: only })).ok).toBe(false);
    expect((await u.req("POST", "/api/auth/passkey/delete-passkey", { id: only })).status).toBe(200);
    expect((await other.req("GET", "/api/me")).status).toBe(401);
    expect((await u.req("GET", "/api/me")).status).toBe(200);
  });
});

describe("開けなくなったゲスト", () => {
  let admin: Client;
  beforeAll(async () => {
    admin = await newUser();
    (env as any).ADMIN_USER_IDS = (await me(admin)).user.id;
  });
  it("書いたものは残り、管理者が量だけを見て消せる。まだ開けるゲストと登録した人の本は、管理者にも見えない", async () => {
    const [gone, here, u] = [await newGuest(), await newGuest(), await newUser()];
    const [a, b, d] = [await newWork(gone), await newWork(here), await newWork(u)];
    for (const [c, id] of [[gone, a], [here, b], [u, d]] as const) await write(c, id, 1, "ひみつの文");
    await expire(gone.id);
    await expire((await env.DB.prepare(`SELECT user_id AS id FROM works WHERE id = ?`).bind(d).first<any>()).id);
    const { works } = await json(await admin.req("GET", "/api/admin/departed"));
    expect(works).toEqual([{ id: a, departed_at: null, written: 1, chars: 5 }]);
    for (const id of [b, d]) expect((await admin.req("DELETE", `/api/admin/works/${id}`, { confirm: true })).status).toBe(404);
    expect((await admin.req("DELETE", `/api/admin/works/${a}`, { confirm: true })).status).toBe(204);
    expect(await env.DB.prepare(`SELECT 1 FROM works WHERE id = ?`).bind(a).first()).toBeNull();
  });
  it("何も書かずに去ったゲストだけを片づける", async () => {
    const [empty, wrote] = [await newGuest(), await newGuest()];
    await newWork(wrote);
    for (const g of [empty, wrote]) await expire(g.id);
    await env.DB.prepare(`UPDATE "user" SET "createdAt" = '2020-01-01T00:00:00.000Z'`).run();
    await newGuest();
    const left = async (id: string) => !!(await env.DB.prepare(`SELECT 1 FROM "user" WHERE id = ?`).bind(id).first());
    expect([await left(empty.id), await left(wrote.id)]).toEqual([false, true]);
  });
});
