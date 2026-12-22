import { Hono } from "hono";
import { CONFIG } from "../config";
import type { AppEnv } from "../env";
import { isAdmin } from "../lib/admin";
import { badRequest, notFound, readJson } from "../lib/http";
import { deleteWork } from "../lib/works";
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

adminRoutes.get("/works", async (c) => {
  const db = c.env.DB;
  const [works, reports] = await Promise.all([
    db
      .prepare(
        `SELECT w.id, w.title, NULLIF(a.handle, '') AS handle, a.display_name, w.suspended_at, w.visibility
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
  const now = new Date().toISOString();
  const id = c.req.param("id");
  const [r] = await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE works AS w SET suspended_at = ? WHERE w.id = ? AND w.suspended_at IS NULL AND ${REACHABLE}`).bind(now, id),
    closeReports(c.env.DB, id, now),
  ]);
  return r!.meta.changes ? c.body(null, 204) : notFound(c);
});

/** 表示に戻す */
adminRoutes.delete("/works/:id/suspension", async (c) => {
  const r = await c.env.DB.prepare(`UPDATE works SET suspended_at = NULL WHERE id = ? AND suspended_at IS NOT NULL`).bind(c.req.param("id")).run();
  return r.meta.changes ? c.body(null, 204) : notFound(c);
});

/** 作品を消す。書き手の手元からも消え、元に戻せない */
adminRoutes.delete("/works/:id", async (c) => {
  const db = c.env.DB;
  const work = await db.prepare(`SELECT w.id FROM works w WHERE w.id = ? AND ${REACHABLE}`).bind(c.req.param("id")).first<{ id: string }>();
  if (!work) return notFound(c);
  if ((await readJson(c))?.confirm !== true) return badRequest(c, "not_confirmed");
  await deleteWork(db, work.id);
  return c.body(null, 204);
});

/** 問題なし：残っている通報を見終わったことにする */
adminRoutes.delete("/works/:id/reports", async (c) => {
  await closeReports(c.env.DB, c.req.param("id"), new Date().toISOString()).run();
  return c.body(null, 204);
});
