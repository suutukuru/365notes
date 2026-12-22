import { Hono } from "hono";
import { CONFIG } from "../config";
import type { AppEnv } from "../env";
import { isAdmin } from "../lib/admin";
import { badRequest, notFound, readJson } from "../lib/http";
import { newId } from "../lib/ids";
import { countChars } from "../lib/text";
import { LAPSED_GUEST } from "../lib/account";
import { deletingWork, DEPARTED } from "../lib/works";
import { VISIBLE_WORK } from "./public";

/**
 * 管理：通報を見る。見える作品を非表示にする・戻す・消す（通報がなくてもできる）。
 *
 * - 管理者でなければ、存在しない URL とまったく同じ 404
 * - 管理者にも、書き手が公開している文しか見せない。手元の文（content）と、公開していない日は決して返さない
 * - だれが通報したかは返さない
 */
export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", async (c, next) => {
  if (!isAdmin(c.env, c.get("viewer"))) return notFound(c);
  await next();
});

/** 手を出せる作品：だれからも見えるもの、または非表示にしてあるもの。それ以外は、存在しない作品と同じ */
const REACHABLE = `(w.suspended_at IS NOT NULL OR (${VISIBLE_WORK}))`;
/** 管理のページに並べる作品：通報が残っているものと、非表示にしてあるもの */
const LISTED = `${REACHABLE} AND (w.suspended_at IS NOT NULL OR EXISTS (SELECT 1 FROM reports r WHERE r.work_id = w.id AND r.closed_at IS NULL))`;

/** 書き手がもう開けない（退会した人と、開けなくなったゲスト）、だれからも見えない作品。題も文も管理者に見せず、残っている量だけを伝えて、消せるようにする。?1 = 今の時刻 */
const LEFT_BEHIND = `(w.user_id = '${DEPARTED}' OR ${LAPSED_GUEST("w.user_id", "?1")}) AND NOT ${REACHABLE}`;

/** 通報が残っている作品の数（「私」の入口に出す） */
export const waitingReports = async (db: D1Database) =>
  (await db.prepare(`SELECT COUNT(DISTINCT w.id) AS n FROM works w JOIN reports r ON r.work_id = w.id AND r.closed_at IS NULL WHERE ${REACHABLE}`).first<{ n: number }>())!.n;

/** 書き手へのひとこと（なくてもよい）。長すぎるなら null */
function readMessage(body: Record<string, unknown> | null): string | null {
  const m = body?.message ?? "";
  if (typeof m !== "string" || m.length > CONFIG.maxNoticeChars * 8 || countChars(m.trim()) > CONFIG.maxNoticeChars) return null;
  return m.trim();
}

/** 書き手に知らせる。退会した書き手には送らない。作品を変える文より先に、同じ条件で並べる */
const notify = (db: D1Database, id: string, kind: "hidden" | "shown" | "deleted" | "message", message: string, now: string, where = "1") =>
  db
    .prepare(
      `INSERT INTO notices (id, user_id, kind, title, message, created_at)
       SELECT ?, w.user_id, ?, w.title, ?, ? FROM works w WHERE w.id = ? AND w.user_id <> '${DEPARTED}' AND ${where}`,
    )
    .bind(newId(), kind, message, now, id);

/** 退会した人の、だれからも見えない作品 */
adminRoutes.get("/departed", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT w.id, w.departed_at, w.written, w.chars FROM works w
      WHERE ${LEFT_BEHIND} ORDER BY w.departed_at IS NULL, w.departed_at, w.id LIMIT 500`,
  )
    .bind(new Date().toISOString())
    .all();
  return c.json({ works: results });
});

adminRoutes.get("/works", async (c) => {
  const db = c.env.DB;
  const [works, reports] = await Promise.all([
    db
      .prepare(
        `SELECT w.id, w.title, NULLIF(a.handle, '') AS handle, a.display_name, w.suspended_at, w.visibility, w.dated
           FROM works w JOIN profiles a ON a.user_id = w.user_id
          WHERE ${LISTED} ORDER BY w.suspended_at IS NOT NULL, w.id LIMIT 200`,
      )
      .all<{ id: string }>(),
    db
      .prepare(
        `SELECT r.id, r.work_id, r.day, r.reason, r.note, r.created_at FROM reports r JOIN works w ON w.id = r.work_id
          WHERE r.closed_at IS NULL AND ${LISTED} ORDER BY r.created_at LIMIT 1000`,
      )
      .all<{ work_id: string }>(),
  ]);
  return c.json({ works: works.results.map((w) => ({ ...w, reports: reports.results.filter((r) => r.work_id === w.id).map(({ work_id: _, ...r }) => r) })) });
});

/** 公開している日の一覧 */
adminRoutes.get("/works/:id", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.day, p.released_chars AS char_count, substr(p.released_content, 1, ?) AS opening
       FROM parts p JOIN works w ON w.id = p.work_id
      WHERE w.id = ? AND ${REACHABLE} AND w.visibility = 'public' AND p.released_content IS NOT NULL ORDER BY p.day`,
  )
    .bind(CONFIG.openingChars, c.req.param("id"))
    .all();
  return c.json({ parts: results });
});

adminRoutes.get("/works/:id/parts/:day", async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT p.day, p.released_content AS content FROM parts p JOIN works w ON w.id = p.work_id
      WHERE w.id = ? AND p.day = ? AND ${REACHABLE} AND w.visibility = 'public' AND p.released_content IS NOT NULL`,
  )
    .bind(c.req.param("id"), Number(c.req.param("day")))
    .first();
  return row ? c.json({ part: row }) : notFound(c);
});

const closeReports = (db: D1Database, id: string, now: string) =>
  db.prepare(`UPDATE reports SET closed_at = ? WHERE work_id = ? AND closed_at IS NULL`).bind(now, id);

/** 非表示にする（残っている通報は見終わったことにする） */
adminRoutes.put("/works/:id/suspension", async (c) => {
  const db = c.env.DB;
  const now = new Date().toISOString();
  const id = c.req.param("id");
  const message = readMessage(await readJson(c));
  if (message === null) return badRequest(c, "invalid_message");
  const where = `w.suspended_at IS NULL AND ${REACHABLE}`;
  const [, r] = await db.batch([
    notify(db, id, "hidden", message, now, where),
    db.prepare(`UPDATE works AS w SET suspended_at = ? WHERE w.id = ? AND ${where}`).bind(now, id),
    closeReports(db, id, now),
  ]);
  return r!.meta.changes ? c.body(null, 204) : notFound(c);
});

/** 見える作品について、書き手に知らせるだけ */
adminRoutes.post("/works/:id/notices", async (c) => {
  const message = readMessage(await readJson(c));
  if (!message) return badRequest(c, "invalid_message");
  const r = await notify(c.env.DB, c.req.param("id"), "message", message, new Date().toISOString(), REACHABLE).run();
  return r.meta.changes ? c.body(null, 204) : notFound(c);
});

/** 表示に戻す */
adminRoutes.delete("/works/:id/suspension", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const [, r] = await db.batch([
    notify(db, id, "shown", "", new Date().toISOString(), "w.suspended_at IS NOT NULL"),
    db.prepare(`UPDATE works SET suspended_at = NULL WHERE id = ? AND suspended_at IS NOT NULL`).bind(id),
  ]);
  return r!.meta.changes ? c.body(null, 204) : notFound(c);
});

/** 作品を消す。書き手の手元からも消え、元に戻せない。書き手がもう開けない作品は、非公開でも消せる */
adminRoutes.delete("/works/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  if (!(await db.prepare(`SELECT 1 FROM works w WHERE w.id = ?2 AND (${REACHABLE} OR (${LEFT_BEHIND}))`).bind(new Date().toISOString(), id).first())) return notFound(c);
  const body = await readJson(c);
  if (body?.confirm !== true) return badRequest(c, "not_confirmed");
  const message = readMessage(body);
  if (message === null) return badRequest(c, "invalid_message");
  await db.batch([notify(db, id, "deleted", message, new Date().toISOString()), ...deletingWork(db, id)]);
  return c.body(null, 204);
});

/** 問題なし：残っている通報を見終わったことにする */
adminRoutes.delete("/works/:id/reports", async (c) => {
  await closeReports(c.env.DB, c.req.param("id"), new Date().toISOString()).run();
  return c.body(null, 204);
});
