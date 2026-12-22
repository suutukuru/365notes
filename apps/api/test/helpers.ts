import { env, SELF } from "cloudflare:test";

export const ORIGIN = "http://localhost:3000";

export type Client = {
  cookie: string;
  req: (method: string, path: string, body?: unknown) => Promise<Response>;
};

export function anon(): Client {
  return client("");
}

function client(cookie: string): Client {
  return {
    cookie,
    req: (method, path, body) =>
      SELF.fetch(`${ORIGIN}${path}`, {
        method,
        headers: {
          Origin: ORIGIN,
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
  };
}

let seq = 0;
/** 新しいユーザーを登録し、プロフィールまで作ったクライアントを返す */
export async function newUser(handle?: string, opts: { profile?: boolean } = {}): Promise<Client & { handle: string }> {
  seq++;
  const h = handle ?? `user_${seq}_${Math.floor(Math.random() * 1e6)}`;
  const res = await SELF.fetch(`${ORIGIN}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${h}@example.com`, password: "password-1234", name: h }),
  });
  if (!res.ok) throw new Error(`sign-up failed: ${res.status} ${await res.text()}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const c = client(cookie);
  if (opts.profile !== false) {
    const p = await c.req("PUT", "/api/me/profile", { handle: h, display_name: `名前${seq}`, timezone: "Asia/Tokyo" });
    if (!p.ok) throw new Error(`profile failed: ${p.status} ${await p.text()}`);
  }
  return { ...c, handle: h };
}

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const tokyoToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date());

/**
 * 作品をはじめて id を返す。started を渡すと、その日数だけ前に始めたことにする
 * （年の初めに走らせても過去の日に書けるよう、DB を直接ずらす）
 */
export async function newWork(c: Client, body: Record<string, unknown> = {}, started = 30): Promise<string> {
  const r = await c.req("POST", "/api/me/works", { title: "題", period: "from_today", dated: true, ...body });
  if (r.status !== 201) throw new Error(`work failed: ${r.status} ${await r.text()}`);
  const { work } = await r.json<any>();
  await env.DB.prepare("UPDATE works SET start_date = ? WHERE id = ?").bind(addDays(work.start_date, -started), work.id).run();
  return work.id;
}

export const write = (c: Client, id: string, day: number, content: string, base = 0) =>
  c.req("PUT", `/api/me/works/${id}/parts/${day}`, { content, base_revision: base });
export const release = (c: Client, id: string, day: number, revision = 1) => c.req("POST", `/api/me/works/${id}/parts/${day}/release`, { revision });
export const publish = (c: Client, id: string, visibility = "public") => c.req("PATCH", `/api/me/works/${id}`, { visibility });
