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
const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/** 登録せずに書いている人 */
export async function newGuest(): Promise<Client & { id: string }> {
  const res = await anon().req("POST", "/api/auth/guest", {});
  if (!res.ok) throw new Error(`guest failed: ${res.status} ${await res.text()}`);
  const c = client(cookieOf(res));
  return { ...c, id: ((await (await c.req("GET", "/api/me")).json()) as any).user.id };
}

/** 復旧コードで入った人 */
export async function byCode(code: string, from: Client = anon()): Promise<Client> {
  const res = await from.req("POST", "/api/auth/recovery/sign-in", { code });
  if (!res.ok) throw new Error(`recovery failed: ${res.status} ${await res.text()}`);
  return client(cookieOf(res));
}

/** パスキーを持たせる（鍵のやりとりそのものは、ブラウザで確かめる） */
export const addKey = (userId: string, id = crypto.randomUUID()) =>
  env.DB.prepare(`INSERT INTO passkey ("id","publicKey","userId","credentialID","counter","deviceType","backedUp") VALUES (?1, 'k', ?2, ?1, 0, 'multiDevice', 1)`).bind(id, userId).run();

/** 新しいユーザーを登録し、プロフィールまで作ったクライアントを返す */
export async function newUser(handle?: string, opts: { profile?: boolean } = {}): Promise<Client & { handle: string }> {
  seq++;
  const h = handle ?? `user_${seq}_${Math.floor(Math.random() * 1e6)}`;
  const c = await newGuest();
  await addKey(c.id);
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
  const r = await c.req("POST", "/api/me/works", { title: "題", period: "year", dated: true, visibility: "private", ...body });
  if (r.status !== 201) throw new Error(`work failed: ${r.status} ${await r.text()}`);
  const { work } = await r.json<any>();
  await env.DB.prepare("UPDATE works SET start_date = ? WHERE id = ?").bind(addDays(work.start_date, -started), work.id).run();
  return work.id;
}

export const write = (c: Client, id: string, day: number, content: string, base = 0) =>
  c.req("PUT", `/api/me/works/${id}/parts/${day}`, { content, base_revision: base });
export const release = (c: Client, id: string, day: number, revision = 1) => c.req("POST", `/api/me/works/${id}/parts/${day}/release`, { revision });
export const publish = (c: Client, id: string, visibility = "public") => c.req("PATCH", `/api/me/works/${id}`, { visibility });
