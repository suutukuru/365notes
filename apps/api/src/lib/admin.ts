import type { Env, Viewer } from "../env";

/** 管理者か。環境変数に書いたユーザー（user.id）だけ。画面や API から増やす道は作らない */
export const isAdmin = (env: Env, viewer: Viewer | null) =>
  !!viewer &&
  (env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(viewer.userId);
