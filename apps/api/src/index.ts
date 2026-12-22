import { Hono } from "hono";
import { createAuth } from "./auth";
import type { AppEnv } from "./env";
import { adminRoutes } from "./routes/admin";
import { meRoutes } from "./routes/me";
import { publicRoutes } from "./routes/public";

const app = new Hono<AppEnv>({ strict: false }).basePath("/api");

// 閲覧者ごとに内容が変わりうるため、API の応答は一切キャッシュさせない
app.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "private, no-store");
  c.header("Vary", "Cookie");
});

// Cookie 認証の CSRF 対策：状態を変えるリクエストは自サイトからのみ受け付ける
app.use("*", async (c, next) => {
  const m = c.req.method;
  // /auth/* は Better Auth が独自に Origin を検査する（Apple の form_post コールバック等のため除外）
  if (new URL(c.req.url).pathname.startsWith("/api/auth/")) return next();
  // 本文の上限（文字数上限 × 最大バイト数 + 余裕）
  const len = Number(c.req.header("Content-Length") ?? 0);
  if (len > 512 * 1024) return c.json({ error: "payload_too_large" }, 413);
  if (m !== "GET" && m !== "HEAD" && m !== "OPTIONS") {
    const origin = c.req.header("Origin");
    const site = c.req.header("Sec-Fetch-Site");
    if (origin ? origin !== c.env.APP_ORIGIN : site === "cross-site") {
      return c.json({ error: "forbidden_origin" }, 403);
    }
  }
  await next();
});

app.on(["GET", "POST"], "/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

// 閲覧者（未ログインなら null）
app.use("*", async (c, next) => {
  const { headers, response: session } = await createAuth(c.env).api.getSession({
    headers: c.req.raw.headers,
    returnHeaders: true,
  });
  c.set("viewer", session ? { userId: session.user.id } : null);
  await next();
  // セッションが延長されたときの Set-Cookie を応答に反映する
  for (const cookie of headers.getSetCookie?.() ?? []) c.res.headers.append("Set-Cookie", cookie);
});

app.route("/me", meRoutes);
app.route("/admin", adminRoutes);
app.route("/", publicRoutes);

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});

export default app;
