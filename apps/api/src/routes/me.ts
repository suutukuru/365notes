import { Hono, type Context } from "hono";
import { CONFIG } from "../config";
import type { AppEnv } from "../env";
import { daysBetween, isValidTimeZone, localDate, yearOf } from "../lib/dates";
import { badRequest, notFound, readJson } from "../lib/http";
import { newId } from "../lib/ids";
import { countBody, countChars, normalizeContent } from "../lib/text";
import { type Heading, HEADINGS, listVisibleWorks, VISIBLE_WORK } from "./public";

/** 世界で最も早く日付が変わるタイムゾーン。これより先の日付は誰にとっても未来 */
const EARLIEST_TZ = "Etc/GMT-14";

type Direction = "vertical" | "horizontal";
type Visibility = "public" | "private";

interface ProfileRow {
  user_id: string;
  handle: string;
  display_name: string;
  bio: string;
  timezone: string;
  default_direction: Direction;
}

interface WorkRow {
  id: string;
  title: string;
  synopsis: string;
  start_date: string;
  days: number;
  writing_direction: Direction;
  visibility: Visibility;
  heading: Heading;
  indent: number;
  blank_lines: "literal" | "paragraph";
  written: number;
  chars: number;
  released: number;
  cheers: number;
}

interface PartRow {
  day: number;
  content: string;
  char_count: number;
  revision: number;
  released_content: string | null;
  heading: Heading | null;
  updated_at: string;
}

const isDirection = (v: unknown): v is Direction => v === "vertical" || v === "horizontal";
const isVisibility = (v: unknown): v is Visibility => v === "public" || v === "private";
const isHeading = (v: unknown): v is Heading => HEADINGS.includes(v as Heading);
const isRevision = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function partView(p: PartRow) {
  return {
    day: p.day,
    content: p.content,
    char_count: p.char_count,
    revision: p.revision,
    /** 読者に出してあるか */
    released: p.released_content !== null,
    /** 出したあとに書き直していて、読者に見えている文と違うか */
    changed: p.released_content !== null && p.released_content !== p.content,
    /** 頁の頭に刷るもの。null は作品の決まりどおり */
    heading: p.heading,
    updated_at: p.updated_at,
  };
}

export const meRoutes = new Hono<AppEnv>();

// ここから先はすべて本人のみ
meRoutes.use("*", async (c, next) => {
  if (!c.get("viewer")) return c.json({ error: "unauthorized" }, 401);
  await next();
});

const uid = (c: { get(k: "viewer"): AppEnv["Variables"]["viewer"] }) => c.get("viewer")!.userId;

async function getProfile(db: D1Database, userId: string) {
  return db
    .prepare(
      `SELECT user_id, handle, display_name, bio, timezone, default_direction
         FROM profiles WHERE user_id = ?`,
    )
    .bind(userId)
    .first<ProfileRow>();
}

meRoutes.get("/", async (c) => {
  const userId = uid(c);
  const [user, profile] = await Promise.all([
    c.env.DB.prepare(`SELECT id, email FROM "user" WHERE id = ?`).bind(userId).first<{ id: string; email: string }>(),
    getProfile(c.env.DB, userId),
  ]);
  return c.json({
    user,
    profile: profile && {
      handle: profile.handle,
      display_name: profile.display_name,
      bio: profile.bio,
      timezone: profile.timezone,
      default_direction: profile.default_direction,
    },
  });
});

/** プロフィールの作成・更新。handle（ユーザーID）は作成時のみ指定でき、以後変更しない（暫定） */
meRoutes.put("/profile", async (c) => {
  const userId = uid(c);
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");

  const existing = await getProfile(c.env.DB, userId);

  const displayName = typeof body.display_name === "string" ? body.display_name.trim() : existing?.display_name;
  if (!displayName || countChars(displayName) > CONFIG.maxDisplayNameChars) return badRequest(c, "invalid_display_name");

  const bio = typeof body.bio === "string" ? body.bio.trim() : existing?.bio ?? "";
  if (countChars(bio) > CONFIG.maxBioChars) return badRequest(c, "invalid_bio");

  const timezone = typeof body.timezone === "string" ? body.timezone : existing?.timezone ?? "Asia/Tokyo";
  if (!isValidTimeZone(timezone)) return badRequest(c, "invalid_timezone");

  const dir = body.default_direction ?? existing?.default_direction ?? "horizontal";
  if (!isDirection(dir)) return badRequest(c, "invalid_direction");

  const now = new Date().toISOString();

  if (!existing) {
    const handle = typeof body.handle === "string" ? body.handle.trim().toLowerCase() : "";
    if (!CONFIG.handlePattern.test(handle)) return badRequest(c, "invalid_handle");
    const r = await c.env.DB.prepare(
      `INSERT INTO profiles (user_id, handle, display_name, bio, timezone, default_direction, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
      .bind(userId, handle, displayName, bio, timezone, dir, now, now)
      .run();
    if (r.meta.changes === 0) return c.json({ error: "handle_taken" }, 409);
  } else {
    if (typeof body.handle === "string" && body.handle.trim().toLowerCase() !== existing.handle) {
      return badRequest(c, "handle_immutable");
    }
    await c.env.DB.prepare(
      `UPDATE profiles SET display_name = ?, bio = ?, timezone = ?, default_direction = ?, updated_at = ?
        WHERE user_id = ?`,
    )
      .bind(displayName, bio, timezone, dir, now, userId)
      .run();
  }
  const p = (await getProfile(c.env.DB, userId))!;
  return c.json({
    profile: {
      handle: p.handle,
      display_name: p.display_name,
      bio: p.bio,
      timezone: p.timezone,
      default_direction: p.default_direction,
    },
  });
});

// これ以降はプロフィール（handle）が必要
meRoutes.use("*", async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (path === "/api/me" || path === "/api/me/profile") return next();
  const p = await getProfile(c.env.DB, uid(c));
  if (!p) return c.json({ error: "profile_required" }, 403);
  await next();
});

// ============================================================ 作品

const WORK_COLUMNS = `w.id, w.title, w.synopsis, w.start_date, w.days, w.writing_direction, w.visibility,
  w.heading, w.indent, w.blank_lines,
  (SELECT COUNT(*) FROM parts p WHERE p.work_id = w.id AND p.content <> '') AS written,
  (SELECT COALESCE(SUM(p.char_count), 0) FROM parts p WHERE p.work_id = w.id) AS chars,
  (SELECT COUNT(*) FROM parts p WHERE p.work_id = w.id AND p.released_content IS NOT NULL) AS released,
  (SELECT COUNT(*) FROM cheers ch WHERE ch.work_id = w.id) AS cheers`;

function ownWork(db: D1Database, userId: string, id: string) {
  return db.prepare(`SELECT ${WORK_COLUMNS} FROM works w WHERE w.id = ? AND w.user_id = ?`).bind(id, userId).first<WorkRow>();
}

/** 題とあらすじの検査。だめなら理由を返す */
function workTexts(body: Record<string, unknown>): { title?: string; synopsis?: string } | string {
  const out: { title?: string; synopsis?: string } = {};
  if (body.title !== undefined) {
    if (typeof body.title !== "string" || body.title.length > CONFIG.maxTitleChars * 8) return "invalid_title";
    out.title = body.title.replace(/\s+/g, " ").trim();
    if (countChars(out.title) > CONFIG.maxTitleChars) return "invalid_title";
  }
  if (body.synopsis !== undefined) {
    if (typeof body.synopsis !== "string" || body.synopsis.length > CONFIG.maxSynopsisChars * 8) return "invalid_synopsis";
    out.synopsis = normalizeContent(body.synopsis);
    if (countChars(out.synopsis) > CONFIG.maxSynopsisChars) return "invalid_synopsis";
  }
  return out;
}

meRoutes.get("/works", async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${WORK_COLUMNS} FROM works w WHERE w.user_id = ? ORDER BY w.created_at DESC, w.id`)
    .bind(uid(c))
    .all<WorkRow>();
  return c.json({ works: results });
});

/**
 * 作品をはじめる。
 * period = "from_today"：今日を第1日として365日 / "calendar"：year の1月1日〜12月31日（今年か来年）
 */
meRoutes.post("/works", async (c) => {
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  const userId = uid(c);
  const db = c.env.DB;
  const profile = (await getProfile(db, userId))!;
  const texts = workTexts(body);
  if (typeof texts === "string") return badRequest(c, texts);
  const dir = body.writing_direction ?? profile.default_direction;
  if (!isDirection(dir)) return badRequest(c, "invalid_direction");

  const now = new Date();
  const today = localDate(now, profile.timezone);
  let start: string;
  let days = 365;
  if (body.period === "from_today") start = today;
  else if (body.period === "calendar") {
    const thisYear = yearOf(today);
    const year = body.year ?? thisYear;
    if (year !== thisYear && year !== thisYear + 1) return badRequest(c, "invalid_year");
    start = `${year}-01-01`;
    days = daysBetween(start, `${year + 1}-01-01`);
  } else return badRequest(c, "invalid_period");

  const id = newId();
  const at = now.toISOString();
  const r = await db
    .prepare(
      `INSERT INTO works (id, user_id, title, synopsis, start_date, days, writing_direction, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM works WHERE user_id = ?) < ?`,
    )
    .bind(id, userId, texts.title ?? "", texts.synopsis ?? "", start, days, dir, at, at, userId, CONFIG.maxWorksPerUser)
    .run();
  if (r.meta.changes === 0) return badRequest(c, "too_many_works");
  return c.json({ work: await ownWork(db, userId, id) }, 201);
});

/** 作品と、書いた日の目次 */
meRoutes.get("/works/:id", async (c) => {
  const db = c.env.DB;
  const work = await ownWork(db, uid(c), c.req.param("id"));
  if (!work) return notFound(c);
  const { results } = await db
    .prepare(
      `SELECT day, char_count, substr(content, 1, ?) AS opening,
              CASE WHEN released_content IS NULL THEN 'written'
                   WHEN released_content <> content THEN 'changed' ELSE 'released' END AS state
         FROM parts WHERE work_id = ? ORDER BY day`,
    )
    .bind(CONFIG.openingChars, work.id)
    .all<{ day: number; char_count: number; opening: string; state: string }>();
  return c.json({ work, parts: results });
});

/** 題・あらすじ・文字の向き・公開設定・組みの決まり。始まる日は変えられない（第N日がずれるため） */
meRoutes.patch("/works/:id", async (c) => {
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  const texts = workTexts(body);
  if (typeof texts === "string") return badRequest(c, texts);
  const dir = body.writing_direction;
  if (dir !== undefined && !isDirection(dir)) return badRequest(c, "invalid_direction");
  const vis = body.visibility;
  if (vis !== undefined && !isVisibility(vis)) return badRequest(c, "invalid_visibility");
  const { heading, indent, blank_lines: blank } = body;
  if (heading !== undefined && !isHeading(heading)) return badRequest(c, "invalid_heading");
  if (indent !== undefined && typeof indent !== "boolean") return badRequest(c, "invalid_indent");
  if (blank !== undefined && blank !== "literal" && blank !== "paragraph") return badRequest(c, "invalid_blank_lines");
  const userId = uid(c);
  const id = c.req.param("id");
  const r = await c.env.DB.prepare(
    `UPDATE works SET title = COALESCE(?, title), synopsis = COALESCE(?, synopsis),
            writing_direction = COALESCE(?, writing_direction), visibility = COALESCE(?, visibility),
            heading = COALESCE(?, heading), indent = COALESCE(?, indent), blank_lines = COALESCE(?, blank_lines), updated_at = ?
      WHERE id = ? AND user_id = ?`,
  )
    .bind(texts.title ?? null, texts.synopsis ?? null, dir ?? null, vis ?? null, heading ?? null, indent === undefined ? null : Number(indent), blank ?? null, new Date().toISOString(), id, userId)
    .run();
  if (r.meta.changes === 0) return notFound(c);
  return c.json({ work: await ownWork(c.env.DB, userId, id) });
});

/** 作品をまるごと消す（元に戻せない。画面で確かめてから呼ぶ） */
meRoutes.delete("/works/:id", async (c) => {
  const db = c.env.DB;
  const work = await ownWork(db, uid(c), c.req.param("id"));
  if (!work) return notFound(c);
  await db.batch([
    ...["cheers", "part_tombstones", "parts"].map((t) => db.prepare(`DELETE FROM ${t} WHERE work_id = ?`).bind(work.id)),
    db.prepare(`DELETE FROM works WHERE id = ?`).bind(work.id),
  ]);
  return c.body(null, 204);
});

/** 本を開く演出でちらっと見せる頁：day より前に書いた日から均等に最大12日。本文は頭だけ */
meRoutes.get("/works/:id/glimpses/:day", async (c) => {
  const work = await ownWork(c.env.DB, uid(c), c.req.param("id"));
  const day = Number(c.req.param("day"));
  if (!work || !Number.isInteger(day)) return notFound(c);
  const { results } = await c.env.DB.prepare(
    `WITH r AS (
       SELECT day, substr(content, 1, 160) AS text, ROW_NUMBER() OVER (ORDER BY day) AS i, COUNT(*) OVER () AS n
         FROM parts WHERE work_id = ? AND day < ? AND content <> ''
     )
     SELECT day, text FROM r WHERE n <= 12 OR (i * 12) / n <> ((i - 1) * 12) / n ORDER BY day`,
  )
    .bind(work.id, day)
    .all<{ day: number; text: string }>();
  return c.json({ pages: results });
});

// ============================================================ 第N日の分

function loadPart(db: D1Database, workId: string, day: number) {
  return db
    .prepare(`SELECT day, content, char_count, revision, released_content, heading, updated_at FROM parts WHERE work_id = ? AND day = ?`)
    .bind(workId, day)
    .first<PartRow>();
}

/** 自分の作品と、その中の日番号を確かめる。だめなら応答を返す */
async function target(c: Context<AppEnv, any>) {
  const work = await ownWork(c.env.DB, uid(c), c.req.param("id")!);
  if (!work) return { error: notFound(c) };
  const day = Number(c.req.param("day"));
  if (!Number.isInteger(day) || day < 1 || day > work.days) return { error: badRequest(c, "invalid_day") };
  return { work, day };
}

/** 未来の日はまだ書けない（旅行中などを考え、最も早いタイムゾーンを基準にする） */
function isFuture(work: WorkRow, day: number): boolean {
  return day > daysBetween(work.start_date, localDate(new Date(), EARLIEST_TZ)) + 1;
}

async function conflict(c: Context, db: D1Database, workId: string, day: number) {
  const part = await loadPart(db, workId, day);
  return c.json({ error: "conflict", part: part && partView(part) }, 409);
}

meRoutes.get("/works/:id/parts/:day", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const db = c.env.DB;
  const [part, near] = await Promise.all([
    loadPart(db, t.work.id, t.day),
    db
      .prepare(
        `SELECT (SELECT MAX(day) FROM parts WHERE work_id = ?1 AND day < ?2 AND content <> '') AS prev,
                (SELECT MIN(day) FROM parts WHERE work_id = ?1 AND day > ?2 AND content <> '') AS next`,
      )
      .bind(t.work.id, t.day)
      .first<{ prev: number | null; next: number | null }>(),
  ]);
  return c.json({ part: part && partView(part), prev: near?.prev ?? null, next: near?.next ?? null });
});

/**
 * 手元の文の保存（自動保存もここ）。読者に見える文は変わらない。
 * - base_revision = 0 は新規。既にあれば 409。それ以外は版が一致するときだけ更新する。
 * - 空の文は、出してある日だけ受け付ける（出していない日を空にするのは DELETE）。
 */
meRoutes.put("/works/:id/parts/:day", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const { work, day } = t;
  const db = c.env.DB;
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  if (isFuture(work, day)) return badRequest(c, "future_day");

  if (typeof body.content !== "string") return badRequest(c, "invalid_content");
  if (body.content.length > CONFIG.maxEntryCodeUnits) return badRequest(c, "too_long");
  const content = normalizeContent(body.content);
  if (countChars(content) > CONFIG.maxEntryChars) return badRequest(c, "too_long");
  const empty = content === "";
  const chars = countBody(content);
  const baseRev = body.base_revision;
  if (!isRevision(baseRev)) return badRequest(c, "invalid_revision");
  if (empty && baseRev === 0) return badRequest(c, "empty_content");

  const now = new Date().toISOString();
  let changed: number;
  if (baseRev === 0) {
    // 以前この日を消していれば、版番号はその続きから（古い端末の版番号と重ならないように）
    const r = await db
      .prepare(
        `INSERT INTO parts (work_id, day, content, char_count, revision, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4,
                 COALESCE((SELECT last_revision FROM part_tombstones WHERE work_id = ?1 AND day = ?2), 0) + 1, ?5, ?5)
         ON CONFLICT DO NOTHING`,
      )
      .bind(work.id, day, content, chars, now)
      .run();
    changed = r.meta.changes;
  } else {
    const r = await db
      .prepare(
        `UPDATE parts SET content = ?, char_count = ?, revision = revision + 1, updated_at = ?
          WHERE work_id = ? AND day = ? AND revision = ? AND (? <> '' OR released_content IS NOT NULL)`,
      )
      .bind(content, chars, now, work.id, day, baseRev, content)
      .run();
    changed = r.meta.changes;
  }
  if (changed === 0) {
    if (empty) {
      const cur = await loadPart(db, work.id, day);
      if (cur?.revision === baseRev && cur.released_content === null) return badRequest(c, "empty_content");
    }
    return conflict(c, db, work.id, day);
  }
  return c.json({ part: partView((await loadPart(db, work.id, day))!) });
});

const buryPart = (db: D1Database, where: string) =>
  db.prepare(
    `INSERT INTO part_tombstones (work_id, day, last_revision) SELECT work_id, day, revision FROM parts WHERE ${where}
     ON CONFLICT (work_id, day) DO UPDATE SET last_revision = excluded.last_revision`,
  );

/** 白紙に戻す。その版のときだけ、まだ出していないときだけ消す */
meRoutes.delete("/works/:id/parts/:day", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const rev = Number(c.req.query("revision"));
  if (!isRevision(rev) || rev === 0) return badRequest(c, "invalid_revision");
  const db = c.env.DB;
  const where = `work_id = ? AND day = ? AND revision = ? AND released_content IS NULL`;
  const [, r] = await db.batch([
    buryPart(db, where).bind(t.work.id, t.day, rev),
    db.prepare(`DELETE FROM parts WHERE ${where}`).bind(t.work.id, t.day, rev),
  ]);
  // 既に無いなら、消えている状態は同じなので成功とする
  if (r!.meta.changes === 0 && (await loadPart(db, t.work.id, t.day))) return conflict(c, db, t.work.id, t.day);
  return c.body(null, 204);
});

/** この頁の頭に刷るもの（日付を入れる・入れない）。文は変わらないので版は進めない。null で作品の決まりに戻す */
meRoutes.patch("/works/:id/parts/:day", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const body = await readJson(c);
  if (!body || (body.heading !== null && !isHeading(body.heading))) return badRequest(c, "invalid_heading");
  const db = c.env.DB;
  await db.prepare(`UPDATE parts SET heading = ? WHERE work_id = ? AND day = ?`).bind(body.heading, t.work.id, t.day).run();
  const part = await loadPart(db, t.work.id, t.day);
  return part ? c.json({ part: partView(part) }) : notFound(c);
});

/** 出す：手元の文を読者に見せる。画面で見ている版（revision）と同じときだけ */
meRoutes.post("/works/:id/parts/:day/release", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const body = await readJson(c);
  if (!isRevision(body?.revision)) return badRequest(c, "invalid_revision");
  const db = c.env.DB;
  const r = await db
    .prepare(
      `UPDATE parts SET released_content = content, released_chars = char_count, released_at = COALESCE(released_at, ?)
        WHERE work_id = ? AND day = ? AND revision = ? AND content <> ''`,
    )
    .bind(new Date().toISOString(), t.work.id, t.day, body.revision)
    .run();
  if (r.meta.changes === 0) return conflict(c, db, t.work.id, t.day);
  return c.json({ part: partView((await loadPart(db, t.work.id, t.day))!) });
});

/** ひっこめる：読者から見えなくする。手元の文は残る（手元が空なら白紙に戻る） */
meRoutes.delete("/works/:id/parts/:day/release", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const db = c.env.DB;
  const emptied = `work_id = ? AND day = ? AND content = '' AND released_content IS NULL`;
  await db.batch([
    db.prepare(`UPDATE parts SET released_content = NULL, released_chars = NULL, released_at = NULL WHERE work_id = ? AND day = ?`).bind(t.work.id, t.day),
    buryPart(db, emptied).bind(t.work.id, t.day),
    db.prepare(`DELETE FROM parts WHERE ${emptied}`).bind(t.work.id, t.day),
  ]);
  const part = await loadPart(db, t.work.id, t.day);
  return c.json({ part: part && partView(part) });
});

// ============================================================ 続きを楽しみにしてる

/** 自分が楽しみにしている作品（いま他人から見えるものだけ） */
meRoutes.get("/cheers", async (c) => {
  const works = await listVisibleWorks(c.env.DB, {
    join: `JOIN cheers mine ON mine.work_id = w.id AND mine.user_id = ?`,
    args: [uid(c)],
    limit: 200,
  });
  return c.json({ works });
});

async function cheerCount(db: D1Database, id: string) {
  return (await db.prepare(`SELECT COUNT(*) AS n FROM cheers WHERE work_id = ?`).bind(id).first<{ n: number }>())!.n;
}

meRoutes.put("/cheers/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const w = await db.prepare(`SELECT w.user_id FROM works w WHERE w.id = ? AND ${VISIBLE_WORK}`).bind(id).first<{ user_id: string }>();
  if (!w) return notFound(c);
  if (w.user_id === uid(c)) return badRequest(c, "own_work");
  await db
    .prepare(`INSERT INTO cheers (work_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`)
    .bind(id, uid(c), new Date().toISOString())
    .run();
  return c.json({ cheers: await cheerCount(db, id), cheered: true });
});

meRoutes.delete("/cheers/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  // 非公開になった作品の数を、取り消しの応答から知られないように、見える作品のときだけ数を返す
  await db.prepare(`DELETE FROM cheers WHERE work_id = ? AND user_id = ?`).bind(id, uid(c)).run();
  const w = await db.prepare(`SELECT 1 FROM works w WHERE w.id = ? AND ${VISIBLE_WORK}`).bind(id).first();
  if (!w) return notFound(c);
  return c.json({ cheers: await cheerCount(db, id), cheered: false });
});
