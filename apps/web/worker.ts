/**
 * 本番の入口。画面（Next.js）と API（apps/api）を、一つの Worker・一つの住所で動かす。
 */
import api from "../api/src/index";
import type { Env } from "../api/src/env";
import { migrate } from "../api/src/lib/migrate";
import { MIGRATIONS } from "../api/src/lib/migrations";
// @ts-ignore 組み立てたときにできる
import web from "./.open-next/worker.js";

type WebEnv = Omit<Env, "APP_ORIGIN"> & { APP_ORIGIN?: string };

/**
 * データベースの形を新しくする。動きはじめに確かめ、済んだら覚えておく。
 * 途中の約束（Promise）は、ほかの通信と分け合わない：始めた通信が途中で切れると、待っている通信が終わらなくなる
 */
let ready = false;
const prepare = async (db: D1Database) => {
  if (ready) return;
  await migrate(db, MIGRATIONS);
  ready = true;
};

export default {
  async fetch(request: Request, env: WebEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol === "http:" && !local) {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 308);
    }
    // 住所を決めるまでは、開かれた住所をそのまま使う（この Worker に届くのは、結びつけた住所だけ）
    const apiEnv: Env = { ...env, APP_ORIGIN: env.APP_ORIGIN || url.origin };
    const publicApi = async (path: string) => {
      await prepare(env.DB);
      return api.fetch(new Request(new URL(path, url)), apiEnv, ctx);
    };
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      try {
        // 秘密の値が入るまで（はじめて上げた直後の数秒）は、だれも入れない
        if ((env.BETTER_AUTH_SECRET ?? "").length < 32) throw new Error("BETTER_AUTH_SECRET is missing");
        await prepare(env.DB);
      } catch (e) {
        console.error("not ready", e);
        return Response.json({ error: "not_ready" }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" } });
      }
      return api.fetch(request, apiEnv, ctx);
    }
    // 画面のサーバ側（lib/server.ts）から、外を回らずに API を読めるようにする。だれとしても入っていない扱い
    (globalThis as { __publicApi?: (path: string) => Promise<Response> }).__publicApi = publicApi;
    return secure(await web.fetch(request, env, ctx));
  },
};

/** ほかのサイトの枠の中に入れさせない・中身の種類を決めつけさせない・どこから来たかを外へ渡さない */
function secure(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set("Strict-Transport-Security", "max-age=31536000");
  out.headers.set("X-Frame-Options", "DENY");
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  // 画面は、いつもサーバに新しいものがないか確かめてから使う（圏外のときは public/sw.js の控え）
  if (/^text\/(html|x-component)/.test(out.headers.get("Content-Type") ?? "")) out.headers.set("Cache-Control", "private, no-cache");
  return out;
}
