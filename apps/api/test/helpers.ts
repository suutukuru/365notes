import { SELF } from "cloudflare:test";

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

/** 綴じる（新規） */
export async function commit(
  c: Client,
  date: string,
  content: string,
  extra: Record<string, unknown> = {},
): Promise<Response> {
  return c.req("PUT", `/api/me/entries/${date}`, {
    content,
    writing_direction: "horizontal",
    base_revision: 0,
    timezone: "Asia/Tokyo",
    ...extra,
  });
}
