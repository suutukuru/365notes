export interface Env {
  DB: D1Database;
  APP_ORIGIN: string;
  BETTER_AUTH_SECRET: string;
  /** 設定されていれば Google ログインを有効にする（フェーズ2） */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export interface Viewer {
  userId: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { viewer: Viewer | null };
};
