import { betterAuth } from "better-auth";
import type { Env } from "./env";

/**
 * 認証（docs/DESIGN.md §8-13：暫定で Better Auth のメール+パスワードのみ）。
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
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    socialProviders: google,
    session: {
      expiresIn: 60 * 60 * 24 * 60, // 60日
      updateAge: 60 * 60 * 24,
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
