import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { anon, newUser, newWork, publish, release, write } from "./helpers";

const json = async (r: Response | Promise<Response>) => (await r).json<any>();

/** 出していない文・公開していない作品は、中身だけでなく「あること」も他人に分かってはならない */
describe("出していないものは他人から一切見えない", () => {
  async function setup() {
    const author = await newUser();
    const reader = await newUser();
    const work = await newWork(author, { title: "公開中の作品" });
    await write(author, work, 1, "第一日");
    await write(author, work, 2, "出していない二日目");
    await write(author, work, 3, "第三日");
    await release(author, work, 1);
    await release(author, work, 3);
    await publish(author, work);
    const hidden = await newWork(author, { title: "非公開の作品" });
    await write(author, hidden, 1, "ひみつ");
    await release(author, hidden, 1); // 出してあっても、作品が非公開なら見えない
    const unreleased = await newWork(author, { title: "まだ何も出していない作品" });
    await write(author, unreleased, 1, "下書き");
    await publish(author, unreleased);
    return { author, reader, work, hidden, unreleased };
  }

  for (const who of ["他のユーザー", "未ログイン", "本人"] as const) {
    it(`${who}：公開 API には、公開中の作品の出した日しか現れない`, async () => {
      const s = await setup();
      const v = who === "他のユーザー" ? s.reader : who === "未ログイン" ? anon() : s.author;
      const shelf = (await json(v.req("GET", "/api/works"))).works.filter((w: any) => w.author.handle === s.author.handle);
      expect(shelf.map((w: any) => w.id)).toEqual([s.work]);
      expect(shelf[0]).toMatchObject({ released: 2, chars: 6, last_day: 3 });
      const user = await json(v.req("GET", `/api/users/${s.author.handle}`));
      expect(user.works.map((w: any) => w.id)).toEqual([s.work]);
      const w = await json(v.req("GET", `/api/works/${s.work}`));
      expect(w.parts.map((p: any) => p.day)).toEqual([1, 3]);
      const p1 = await json(v.req("GET", `/api/works/${s.work}/parts/1`));
      expect(p1).toEqual({ part: { day: 1, content: "第一日", char_count: 3, heading: "day", date: null }, prev: null, next: 3 });
    });
  }

  it("非公開・未提出・存在しないは、まったく同じ 404", async () => {
    const s = await setup();
    const nope = "0".repeat(32);
    const paths = [
      `/api/works/${s.hidden}`, `/api/works/${s.unreleased}`, `/api/works/${nope}`,
      `/api/works/${s.hidden}/parts/1`, `/api/works/${s.unreleased}/parts/1`, `/api/works/${nope}/parts/1`,
      `/api/works/${s.work}/parts/2`, `/api/works/${s.work}/parts/4`, "/api/users/nobody_here",
    ];
    const bodies = new Set<string>();
    for (const p of paths) {
      const r = await s.reader.req("GET", p);
      expect(r.status, p).toBe(404);
      bodies.add(await r.text());
    }
    // 楽しみにする操作からも分からない
    for (const id of [s.hidden, s.unreleased, nope]) {
      for (const m of ["PUT", "DELETE"]) {
        const r = await s.reader.req(m, `/api/me/cheers/${id}`);
        expect(r.status).toBe(404);
        bodies.add(await r.text());
      }
    }
    expect(bodies.size).toBe(1);
  });

  it("出したあとの推敲は、もう一度出すまで見えない（目次の書き出し・字数にも）", async () => {
    const { author, reader, work } = await setup();
    await write(author, work, 1, "推敲の途中の長い文", 1);
    const see = async () => {
      const p = await json(reader.req("GET", `/api/works/${work}/parts/1`));
      const w = await json(reader.req("GET", `/api/works/${work}`));
      return [p.part.content, w.parts[0].opening, w.work.chars];
    };
    expect(await see()).toEqual(["第一日", "第一日", 6]);
    await release(author, work, 1, 2);
    expect(await see()).toEqual(["推敲の途中の長い文", "推敲の途中の長い文", 12]);
  });

  it("ひっこめる・非公開にすると、すぐに見えなくなる", async () => {
    const { author, reader, work } = await setup();
    await author.req("DELETE", `/api/me/works/${work}/parts/1/release`);
    expect((await reader.req("GET", `/api/works/${work}/parts/1`)).status).toBe(404);
    expect((await json(author.req("GET", `/api/me/works/${work}/parts/1`))).part.content).toBe("第一日");
    await publish(author, work, "private");
    expect((await reader.req("GET", `/api/works/${work}`)).status).toBe(404);
    expect((await reader.req("GET", `/api/works/${work}/parts/3`)).status).toBe(404);
  });

  it("公開の応答は許可したフィールドだけを返す", async () => {
    const { reader, work } = await setup();
    const r = await json(reader.req("GET", `/api/works/${work}`));
    expect(Object.keys(r).sort()).toEqual(["cheered", "parts", "work"]);
    expect(Object.keys(r.work).sort()).toEqual(
      ["author", "blank_lines", "chars", "cheers", "cover", "dated", "days", "finished", "id", "indent", "last_day", "released", "synopsis", "title", "writing_direction"],
    );
    expect(Object.keys(r.work.author).sort()).toEqual(["display_name", "handle"]);
    expect(Object.keys(r.parts[0]).sort()).toEqual(["char_count", "day", "headings", "opening"]);
  });

  it("他人の作品は、読むことも書くことも消すこともできない", async () => {
    const { author, reader, work } = await setup();
    const p = `/api/me/works/${work}`;
    const calls: [string, string, unknown?][] = [
      ["GET", p], ["PATCH", p, { title: "のっとり" }], ["DELETE", p],
      ["GET", `${p}/glimpses/3`], ["GET", `${p}/parts/2`], ["PUT", `${p}/parts/2`, { content: "x", base_revision: 1 }],
      ["DELETE", `${p}/parts/2?revision=1`], ["POST", `${p}/parts/2/release`, { revision: 1 }], ["DELETE", `${p}/parts/1/release`],
    ];
    for (const [m, path, body] of calls) {
      expect((await reader.req(m, path, body)).status, `${m} ${path}`).toBe(404);
      expect((await anon().req(m, path, body)).status, `${m} ${path}`).toBe(401);
    }
    const mine = await json(author.req("GET", p));
    expect(mine.work.title).toBe("公開中の作品");
    expect(mine.parts).toHaveLength(3);
  });

  it("別オリジンからの書き込みは拒否し、応答はキャッシュさせない", async () => {
    const { author, work } = await setup();
    const r = await SELF.fetch(`http://localhost:3000/api/me/works/${work}`, {
      method: "PATCH",
      headers: { Origin: "https://evil.example", Cookie: author.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ visibility: "private" }),
    });
    expect(r.status).toBe(403);
    expect((await anon().req("GET", `/api/works/${work}`)).headers.get("Cache-Control")).toContain("no-store");
  });

  it("なくした道（同じ日・ランダム）は残っていない", async () => {
    expect((await anon().req("GET", "/api/random")).status).toBe(404);
    expect((await anon().req("GET", "/api/days/2026-03-01")).status).toBe(404);
  });
});

describe("続きを楽しみにしてる", () => {
  it("1人1つ。人数は誰にでも見え、自分が押したかは自分にだけ分かる", async () => {
    const author = await newUser();
    const [a, b] = [await newUser(), await newUser()];
    const id = await newWork(author);
    await write(author, id, 1, "はじまり");
    await release(author, id, 1);
    await publish(author, id);
    expect(await json(a.req("PUT", `/api/me/cheers/${id}`))).toEqual({ cheers: 1, cheered: true });
    expect(await json(a.req("PUT", `/api/me/cheers/${id}`))).toEqual({ cheers: 1, cheered: true });
    expect(await json(b.req("PUT", `/api/me/cheers/${id}`))).toEqual({ cheers: 2, cheered: true });
    expect((await author.req("PUT", `/api/me/cheers/${id}`)).status).toBe(400);
    expect((await anon().req("PUT", `/api/me/cheers/${id}`)).status).toBe(401);
    const seen = await json(anon().req("GET", `/api/works/${id}`));
    expect([seen.work.cheers, seen.cheered]).toEqual([2, false]);
    expect((await json(a.req("GET", `/api/works/${id}`))).cheered).toBe(true);
    expect((await json(author.req("GET", `/api/me/works/${id}`))).work.cheers).toBe(2);
    expect((await json(a.req("GET", "/api/me/cheers"))).works.map((w: any) => w.id)).toEqual([id]);
    // 非公開にすると、読者の棚からも消える
    await publish(author, id, "private");
    expect((await json(a.req("GET", "/api/me/cheers"))).works).toEqual([]);
    await publish(author, id);
    expect(await json(b.req("DELETE", `/api/me/cheers/${id}`))).toEqual({ cheers: 1, cheered: false });
  });
});
