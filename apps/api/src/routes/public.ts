import { Hono } from "hono";
import { CONFIG } from "../config";
import { isNamed } from "../lib/account";
import type { AppEnv } from "../env";
import { badRequest, notFound } from "../lib/http";
import { headlines } from "../lib/text";

/**
 * 公開側の API。
 *
 * 原則：ここにあるすべてのクエリは、閲覧者が誰であっても（書き手本人であっても）
 *   1. 公開中で（運営が止めておらず）、出した日が一つ以上ある作品（VISIBLE_WORK）
 *   2. その中の、出した文（released_content）
 * だけから結果を導く。書き手の手元の文（content）は決して参照しない。
 * 非公開の作品・まだ何も出していない作品・存在しない作品は、まったく同じ 404 になる。
 *
 * 返すフィールドは許可リスト方式。始まった日・更新日時・版番号は返さない
 * （日付は、書き手が「頁の頭に日付を刷る」と決めた、出してある頁の分だけ）。
 * 目次の抜けが「白紙」なのか「出していない」のかは、読者には区別できない。
 */
export const publicRoutes = new Hono<AppEnv>();

/** 書き手が公開していて、運営が止めていない */
const OPEN_WORK = `w.visibility = 'public' AND w.suspended_at IS NULL`;

export const VISIBLE_WORK = `${OPEN_WORK} AND w.released > 0`;

/** 頁の頭に刷るもの */
export const HEADINGS = ["day", "day_date", "date", "none"] as const;
export type Heading = (typeof HEADINGS)[number];

interface PublicWorkRow {
  id: string;
  title: string;
  synopsis: string;
  days: number;
  writing_direction: "vertical" | "horizontal";
  indent: number;
  blank_lines: "literal" | "paragraph";
  dated: number;
  finished: number;
  released: number;
  chars: number;
  last_day: number;
  cheers: number;
  cover: string;
  handle: string;
  display_name: string;
}

function workView(r: PublicWorkRow) {
  return {
    id: r.id,
    title: r.title,
    synopsis: r.synopsis,
    cover: r.cover,
    days: r.days,
    writing_direction: r.writing_direction,
    indent: r.indent,
    blank_lines: r.blank_lines,
    /** 日付と結びついた作品か（第N日か、第N回か）・書き終えたか */
    dated: r.dated,
    finished: r.finished,
    /** 出した日数・その字数・いちばん新しい日 */
    released: r.released,
    chars: r.chars,
    last_day: r.last_day,
    /** 続きを楽しみにしている人の数（暫定で誰にでも見せる。docs/DESIGN.md §8） */
    cheers: r.cheers,
    /** 退会した書き手なら handle は null */
    author: { handle: r.handle || null, display_name: r.display_name },
  };
}

/** 見える作品を、新しい日が出た順に。人気順は作らない */
export async function listVisibleWorks(
  db: D1Database,
  opt: { join?: string; where?: string; args?: (string | number)[]; limit: number; offset?: number },
) {
  const { results } = await db
    .prepare(
      `SELECT w.id, w.title, w.synopsis, w.cover, w.days, w.writing_direction, w.indent, w.blank_lines, w.dated, w.finished_at IS NOT NULL AS finished,
              a.handle, a.display_name, w.released, w.released_chars AS chars, w.released_last AS last_day,
              (SELECT COUNT(*) FROM cheers ch WHERE ch.work_id = w.id) AS cheers
         FROM works w
         JOIN profiles a ON a.user_id = w.user_id
         ${opt.join ?? ""}
        WHERE ${VISIBLE_WORK} ${opt.where ? `AND ${opt.where}` : ""}
        ORDER BY w.released_new DESC, w.id
        LIMIT ? OFFSET ?`,
    )
    .bind(...(opt.args ?? []), opt.limit, opt.offset ?? 0)
    .all<PublicWorkRow>();
  return results.map(workView);
}

const findWork = async (db: D1Database, id: string) => (await listVisibleWorks(db, { where: "w.id = ?", args: [id], limit: 1 }))[0] ?? null;

/** みんなの本棚 */
publicRoutes.get("/works", async (c) => {
  const offset = Number(c.req.query("offset") ?? 0);
  if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) return badRequest(c, "invalid_offset");
  const works = await listVisibleWorks(c.env.DB, { limit: CONFIG.shelfLimit + 1, offset });
  const more = works.length > CONFIG.shelfLimit;
  return c.json({ works: works.slice(0, CONFIG.shelfLimit), next_offset: more ? offset + CONFIG.shelfLimit : null });
});

/** 目次の一行：書き出しと、書き手が付けた見出し */
export const tocPart = <T extends { headed: string | null }>({ headed, ...p }: T) => ({ ...p, headings: headlines(headed) });

/** 作品の扉と目次 */
publicRoutes.get("/works/:id", async (c) => {
  const db = c.env.DB;
  const work = await findWork(db, c.req.param("id"));
  if (!work) return notFound(c);
  const viewer = c.get("viewer");
  const [parts, mine] = await Promise.all([
    db
      .prepare(
        `SELECT day, released_chars AS char_count, substr(released_content, 1, ?) AS opening,
                CASE WHEN instr(released_content, '見出し') THEN released_content END AS headed
           FROM parts WHERE work_id = ? AND released_content IS NOT NULL ORDER BY day`,
      )
      .bind(CONFIG.openingChars, work.id)
      .all<{ day: number; char_count: number; opening: string; headed: string | null }>(),
    viewer
      ? db.prepare(`SELECT 1 FROM cheers WHERE work_id = ? AND user_id = ?`).bind(work.id, viewer.userId).first()
      : null,
  ]);
  return c.json({ work, parts: parts.results.map(tocPart), cheered: mine !== null });
});

/** 出した文と、前後の出した日 */
publicRoutes.get("/works/:id/parts/:day", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const day = Number(c.req.param("day"));
  if (!Number.isInteger(day)) return notFound(c);
  const row = await db
    .prepare(
      `SELECT p.day, p.released_content AS content, p.released_chars AS char_count,
              COALESCE(p.heading, w.heading) AS heading,
              CASE WHEN w.dated AND COALESCE(p.heading, w.heading) IN ('day_date', 'date') THEN date(w.start_date, '+' || (p.day - 1) || ' days') END AS date,
              (SELECT MAX(day) FROM parts WHERE work_id = p.work_id AND day < p.day AND released_content IS NOT NULL) AS prev,
              (SELECT MIN(day) FROM parts WHERE work_id = p.work_id AND day > p.day AND released_content IS NOT NULL) AS next
         FROM parts p JOIN works w ON w.id = p.work_id
        WHERE w.id = ? AND ${OPEN_WORK} AND p.day = ? AND p.released_content IS NOT NULL`,
    )
    .bind(id, day)
    .first<{ day: number; content: string; char_count: number; heading: Heading; date: string | null; prev: number | null; next: number | null }>();
  if (!row) return notFound(c);
  const { prev, next, ...part } = row;
  return c.json({ part, prev, next });
});

/** 書き手のページ：公開プロフィールと、見える作品 */
publicRoutes.get("/users/:handle", async (c) => {
  const handle = c.req.param("handle");
  if (!CONFIG.handlePattern.test(handle.toLowerCase())) return notFound(c);
  const u = await c.env.DB.prepare(`SELECT user_id, handle, display_name, bio FROM profiles WHERE handle = ?`)
    .bind(handle)
    .first<{ user_id: string; handle: string; display_name: string; bio: string }>();
  if (!u || !isNamed(u.handle)) return notFound(c);
  const works = await listVisibleWorks(c.env.DB, { where: "w.user_id = ?", args: [u.user_id], limit: 100 });
  return c.json({ user: { handle: u.handle, display_name: u.display_name, bio: u.bio }, works });
});
