import { passkey } from "@better-auth/passkey";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import type { Env } from "./env";
import { adoptGuest, guestProfile, isFresh, isRegistered, placeholderEmail, readCode, sweepEmptyGuests, userOfCode } from "./lib/account";
import { isValidTimeZone } from "./lib/dates";

/** パスキーのまわりで、登録済みの人には「いま確かめ直したばかり」を求める操作 */
const GUARDED = ["/passkey/generate-register-options", "/passkey/verify-registration", "/passkey/delete-passkey", "/passkey/update-passkey"];

/** ゲストと復旧コード */
const guests = (env: Env) =>
  ({
    id: "guests",
    endpoints: {
      /** 登録せずに書きはじめる。もう入っているなら、そのまま */
      startGuest: createAuthEndpoint("/guest", { method: "POST" }, async (ctx) => {
        if (await getSessionFromCtx(ctx)) return ctx.json({ ok: true });
        const tz = (ctx.body as { timezone?: unknown } | undefined)?.timezone;
        const now = new Date();
        const user = await ctx.context.internalAdapter.createUser({ name: "ゲスト", email: placeholderEmail(), emailVerified: false, createdAt: now, updatedAt: now }, { method: "guest" });
        // はじめての人を待たせないよう、いっしょにできることは同時に。片づけも、ここでついでに行う
        const [session, [profile]] = await Promise.all([
          ctx.context.internalAdapter.createSession(user.id),
          env.DB.batch([guestProfile(env.DB, user.id, typeof tz === "string" && isValidTimeZone(tz) ? tz : "Asia/Tokyo", now.toISOString()), sweepEmptyGuests(env.DB, now.toISOString())]),
        ]);
        await setSessionCookie(ctx, { session, user });
        // GET /api/me と同じ形。画面は、これだけで書く画面を開ける
        return ctx.json({ ok: true, me: { user: { id: user.id }, guest: true, recovery: false, named: false, unread: 0, profile: profile!.results[0] } });
      }),
      /** 復旧コードで入る。コードは、作り直すまで使える */
      signInWithCode: createAuthEndpoint("/recovery/sign-in", { method: "POST" }, async (ctx) => {
        const code = readCode((ctx.body as { code?: unknown } | undefined)?.code);
        const userId = code && (await userOfCode(env.DB, code));
        const user = userId && (await ctx.context.internalAdapter.findUserById(userId));
        if (!user) throw new APIError("UNAUTHORIZED", { code: "WRONG_CODE", message: "wrong code" });
        await setSessionCookie(ctx, { session: await ctx.context.internalAdapter.createSession(user.id), user });
        return ctx.json({ ok: true });
      }),
    },
    hooks: {
      before: [
        {
          matcher: (ctx) => GUARDED.includes(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const s = await getSessionFromCtx(ctx);
            if (!s || !(await isRegistered(env.DB, s.user.id))) return; // ゲストの一つ目の鍵。ログインの有無は、このあと本体が見る
            if (!isFresh(s.session.createdAt)) throw new APIError("FORBIDDEN", { code: "NOT_FRESH", message: "confirm again" });
            if (ctx.path !== "/passkey/delete-passkey") return;
            const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM passkey WHERE "userId" = ?`).bind(s.user.id).first<{ n: number }>();
            if (n!.n <= 1) throw new APIError("BAD_REQUEST", { code: "LAST_PASSKEY", message: "last passkey" });
          }),
        },
      ],
      after: [
        {
          // ゲストのまま前の登録で入り直した人の、書きかけの本を移す
          matcher: (ctx) => ctx.path === "/passkey/verify-authentication" || ctx.path === "/recovery/sign-in",
          handler: createAuthMiddleware(async (ctx) => {
            const next = ctx.context.newSession;
            if (!next) return;
            const old = await getSessionFromCtx(ctx, { disableRefresh: true });
            if (old && old.user.id !== next.user.id) await adoptGuest(env.DB, old.user.id, next.user.id);
          }),
        },
        {
          // 鍵を足したときも、顔や指紋で確かめている。このログインを「確かめ直したばかり」にする
          matcher: (ctx) => ctx.path === "/passkey/verify-registration",
          handler: createAuthMiddleware(async (ctx) => {
            const s = !(ctx.context.returned instanceof Error) && (await getSessionFromCtx(ctx, { disableRefresh: true }));
            if (s) await env.DB.prepare(`UPDATE "session" SET "createdAt" = ? WHERE id = ?`).bind(new Date().toISOString(), s.session.id).run();
          }),
        },
        {
          // 鍵を消すのは、端末をなくしたときなど。ほかの端末のログインも切る
          matcher: (ctx) => ctx.path === "/passkey/delete-passkey",
          handler: createAuthMiddleware(async (ctx) => {
            const s = !(ctx.context.returned instanceof Error) && (await getSessionFromCtx(ctx, { disableRefresh: true }));
            if (s) await env.DB.prepare(`DELETE FROM "session" WHERE "userId" = ? AND id <> ?`).bind(s.user.id, s.session.id).run();
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;

/**
 * 認証（docs/DESIGN.md「ゲストとパスキー」）。メールアドレスもパスワードも預からない。
 * Google は環境変数があれば有効化。Apple はフェーズ2。
 */
export function createAuth(env: Env) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {};
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.APP_ORIGIN,
    basePath: "/api/auth",
    trustedOrigins: [env.APP_ORIGIN],
    socialProviders: google,
    session: {
      expiresIn: 60 * 60 * 24 * 60, // 60日
      updateAge: 60 * 60 * 24,
      freshAge: 0, // 確かめ直しは guests の hooks で見る（ゲストの一つ目の鍵には要らないため）
    },
    // 接続元のアドレスとブラウザの種類は残さない
    advanced: { ipAddress: { disableIpTracking: true } },
    databaseHooks: { session: { create: { before: async (s) => ({ data: { ...s, ipAddress: null, userAgent: null } }) } } },
    plugins: [
      guests(env),
      passkey({
        // 住所（ドメイン）を変えると、それまでのパスキーは使えなくなる
        rpID: new URL(env.APP_ORIGIN).hostname,
        rpName: "365日かけて",
        origin: env.APP_ORIGIN,
        // 名前を打たずに入れるよう、鍵の側に利用者を覚えさせる。顔や指紋などの確かめも必ず行う
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      }),
    ],
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
