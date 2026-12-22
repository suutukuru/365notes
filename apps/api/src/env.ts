export interface Env {
  DB: D1Database;
  APP_ORIGIN: string;
  BETTER_AUTH_SECRET: string;
  /** 同じ接続元から、ゲストを作る・復旧コードを試す回数の制限（なければ制限しない） */
  LIMIT_AUTH?: RateLimit;
  /** 管理者の user.id（カンマ区切り）。なければ、だれも管理できない */
  ADMIN_USER_IDS?: string;
  /** 設定されていれば Google ログインを有効にする（フェーズ2） */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export interface Viewer {
  userId: string;
  /** このログインを始めた時刻 */
  since: number;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { viewer: Viewer | null };
};
