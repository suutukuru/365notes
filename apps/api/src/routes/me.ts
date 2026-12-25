import { Hono, type Context } from "hono";
import { CONFIG } from "../config";
import type { AppEnv } from "../env";
import { confirmCode, isFresh, isNamed, isRegistered, issueCode, readCode, REGISTERED } from "../lib/account";
import { isAdmin } from "../lib/admin";
import { deletingWork, DEPARTED } from "../lib/works";
import { daysBetween, isSpan, isSpanDays, isValidTimeZone, localDate, spanDays, yearOf } from "../lib/dates";
import { badRequest, notFound, readJson } from "../lib/http";
import { newId, workIdFor } from "../lib/ids";
import { countBody, countChars, normalizeContent } from "../lib/text";
import { type Heading, HEADINGS, listVisibleWorks, tocPart, VISIBLE_WORK } from "./public";
import { waitingReports } from "./admin";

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
  dated: number;
  finished_at: string | null;
  /** いちばん後ろの、書いた回と公開した回 */
  last: number;
  released_last: number;
  /** いちばん前の、書いた回 */
  first: number;
  /** いちばん後ろの、書いた回の字数。まだ書いていなければ null */
  last_chars: number | null;
  /** 表紙の「形-色」。空なら、おまかせ */
  cover: string;
  cheers: number;
  /** 運営が公開を止めているか */
  suspended: number;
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
  const admin = isAdmin(c.env, c.get("viewer"));
  const [user, profile, unread, waiting, account] = await Promise.all([
    c.env.DB.prepare(`SELECT id FROM "user" WHERE id = ?`).bind(userId).first<{ id: string }>(),
    getProfile(c.env.DB, userId),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM notices WHERE user_id = ? AND read_at IS NULL`).bind(userId).first<{ n: number }>(),
    admin ? waitingReports(c.env.DB) : 0,
    c.env.DB.prepare(`SELECT ${REGISTERED("?1")} AS registered, EXISTS (SELECT 1 FROM recovery_codes WHERE user_id = ?1 AND confirmed_at IS NOT NULL) AS recovery`).bind(userId).first<{ registered: number; recovery: number }>(),
  ]);
  return c.json({
    user,
    /** 登録せずに書いている人 */
    guest: !account!.registered,
    /** 復旧コードを控えてあるか */
    recovery: !!account!.recovery,
    /** 書き手の名前を決めてあるか（決めるまでは公開できない） */
    named: !!profile && isNamed(profile.handle),
    /** まだ読んでいない、運営からのお知らせの数 */
    unread: unread!.n,
    ...(admin ? { admin: true, waiting } : {}),
    profile: profile && {
      handle: profile.handle,
      display_name: profile.display_name,
      bio: profile.bio,
      timezone: profile.timezone,
      default_direction: profile.default_direction,
    },
  });
});

/** 運営からのお知らせ。新しい順 */
meRoutes.get("/notices", async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT id, kind, title, message, created_at, read_at FROM notices WHERE user_id = ? ORDER BY created_at DESC, id LIMIT 100`)
    .bind(uid(c))
    .all();
  return c.json({ notices: results });
});

/** 見せた分（until まで）を読んだことにする */
meRoutes.put("/notices/read", async (c) => {
  const until = (await readJson(c))?.until;
  if (typeof until !== "string") return badRequest(c, "invalid_until");
  await c.env.DB.prepare(`UPDATE notices SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND created_at <= ?`).bind(new Date().toISOString(), uid(c), until).run();
  return c.body(null, 204);
});

const handleHash = async (handle: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`365notes:${handle}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * 退会：登録をすべて消す。作品は残し、書き手との結びつきだけを切る（消したい人は、先に作品を消してから退会する）。
 * 公開していた作品は「退会した書き手」の作品として読める。非公開の作品と、まだ出していない文は、だれからも見えないまま残る
 */
meRoutes.delete("/", async (c) => {
  if ((await readJson(c))?.confirm !== true) return badRequest(c, "not_confirmed");
  const userId = uid(c);
  const db = c.env.DB;
  const profile = await getProfile(db, userId);
  const mine = `work_id IN (SELECT id FROM works WHERE user_id = ?)`;
  const del = (sql: string) => db.prepare(sql).bind(userId);
  await db.batch([
    // 同じユーザーIDを別の人が取って、なりすませないようにする
    ...(profile && isNamed(profile.handle) ? [db.prepare(`INSERT INTO retired_handles (handle_hash) VALUES (?) ON CONFLICT DO NOTHING`).bind(await handleHash(profile.handle))] : []),
    // 書き直す前の文と、いつ書いたかは、書き手のためのものなので残さない
    ...["writing_days", "part_versions", "part_tombstones"].map((t) => del(`DELETE FROM ${t} WHERE ${mine}`)),
    db.prepare(`UPDATE works SET user_id = ?, departed_at = ? WHERE user_id = ?`).bind(DEPARTED, new Date().toISOString(), userId),
    del(`DELETE FROM cheers WHERE user_id = ?`),
    del(`UPDATE reports SET reporter_id = NULL WHERE reporter_id = ?`),
    del(`DELETE FROM notices WHERE user_id = ?`),
    del(`DELETE FROM legacy_drafts WHERE user_id = ?`),
    del(`DELETE FROM profiles WHERE user_id = ?`),
    del(`DELETE FROM recovery_codes WHERE user_id = ?`),
    del(`DELETE FROM passkey WHERE "userId" = ?`),
    del(`DELETE FROM session WHERE "userId" = ?`),
    del(`DELETE FROM account WHERE "userId" = ?`),
    del(`DELETE FROM "user" WHERE id = ?`),
  ]);
  return c.body(null, 204);
});

// ------------------------------------------------------------ 登録

/**
 * 復旧コードを作る（前のコードは、新しいほうを控えたと確かめるまで使える）。
 * 開いたままの端末をさわった人に作られないよう、確かめ直した直後だけ
 */
meRoutes.post("/recovery", async (c) => {
  const { userId, since } = c.get("viewer")!;
  if (!(await isRegistered(c.env.DB, userId))) return c.json({ error: "registration_required" }, 403);
  if (!isFresh(since)) return c.json({ error: "not_fresh" }, 403);
  return c.json({ code: await issueCode(c.env.DB, userId) }, 201);
});

/** コードを控えた */
meRoutes.put("/recovery", async (c) => {
  const code = readCode((await readJson(c))?.code);
  if (!code || !(await confirmCode(c.env.DB, uid(c), code))) return badRequest(c, "wrong_code");
  return c.body(null, 204);
});

/** ほかの人に届くこと（楽しみにする・通報する）は、登録した人だけ */
for (const path of ["/cheers/:id", "/reports/:id"])
  meRoutes.put(path, async (c, next) => {
    if (!(await isRegistered(c.env.DB, uid(c)))) return c.json({ error: "registration_required" }, 403);
    await next();
  });

// ------------------------------------------------------------ 通報

const REASONS = ["rights", "harassment", "minor", "illegal", "spam", "other"];

/** 公開されている作品を運営に知らせる。見えない作品は、存在しない作品と同じ 404 */
meRoutes.put("/reports/:id", async (c) => {
  const db = c.env.DB;
  const userId = uid(c);
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  const day = body.day ?? null;
  if (day !== null && !Number.isInteger(day)) return badRequest(c, "invalid_day");
  if (!REASONS.includes(body.reason as string)) return badRequest(c, "invalid_reason");
  const note = body.note ?? "";
  if (typeof note !== "string" || note.length > CONFIG.maxReportNoteChars * 8 || countChars(note.trim()) > CONFIG.maxReportNoteChars) return badRequest(c, "invalid_note");
  const work = await db
    .prepare(
      `SELECT w.id, w.user_id FROM works w WHERE w.id = ?1 AND ${VISIBLE_WORK}
          AND (?2 IS NULL OR EXISTS (SELECT 1 FROM parts p WHERE p.work_id = w.id AND p.day = ?2 AND p.released_content IS NOT NULL))`,
    )
    .bind(c.req.param("id"), day)
    .first<{ id: string; user_id: string }>();
  if (!work) return notFound(c);
  if (work.user_id === userId) return badRequest(c, "own_work");
  const now = new Date();
  // 同じ作品への二度目は、前の通報を書きかえる
  const r = await db
    .prepare(
      `INSERT INTO reports (id, work_id, day, reporter_id, reason, note, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
        WHERE (SELECT COUNT(*) FROM reports WHERE reporter_id = ?4 AND created_at > ?8 AND work_id <> ?2) < ${CONFIG.maxReportsPerDay}
       ON CONFLICT (work_id, reporter_id) WHERE closed_at IS NULL DO UPDATE SET day = excluded.day, reason = excluded.reason, note = excluded.note, created_at = excluded.created_at`,
    )
    .bind(newId(), work.id, day, userId, body.reason, note.trim(), now.toISOString(), new Date(now.getTime() - 86_400_000).toISOString())
    .run();
  if (r.meta.changes === 0) return c.json({ error: "too_many_reports" }, 429);
  return c.body(null, 204);
});

/** プロフィールの作成・更新。handle（ユーザーID）は一度だけ決められ、以後変更しない（暫定）。ゲストは仮のものから始まる */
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

  if (!existing || (body.handle !== undefined && !isNamed(existing.handle))) {
    const handle = typeof body.handle === "string" ? body.handle.trim().toLowerCase() : "";
    if (!CONFIG.handlePattern.test(handle) || !isNamed(handle)) return badRequest(c, "invalid_handle");
    if (!(await isRegistered(c.env.DB, userId))) return c.json({ error: "registration_required" }, 403);
    if (await c.env.DB.prepare(`SELECT 1 FROM retired_handles WHERE handle_hash = ?`).bind(await handleHash(handle)).first()) return c.json({ error: "handle_taken" }, 409);
    const r = await c.env.DB.prepare(
      `INSERT INTO profiles (user_id, handle, display_name, bio, timezone, default_direction, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET handle = excluded.handle, display_name = excluded.display_name, bio = excluded.bio,
              timezone = excluded.timezone, default_direction = excluded.default_direction, updated_at = excluded.updated_at
         WHERE NOT EXISTS (SELECT 1 FROM profiles o WHERE o.handle = excluded.handle AND o.user_id <> excluded.user_id)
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
  // 読むだけの人（楽しみにする・通報する）には、名前を決めてもらわなくてよい
  if (path === "/api/me" || path === "/api/me/profile" || /^\/api\/me\/(cheers|reports|notices|recovery)(\/|$)/.test(path)) return next();
  const p = await getProfile(c.env.DB, uid(c));
  if (!p) return c.json({ error: "profile_required" }, 403);
  await next();
});

// ============================================================ 作品

/** 公開できるのは、登録して、書き手の名前を決めた人だけ。だめなら理由を返す */
async function cannotPublish(db: D1Database, userId: string) {
  if (!(await isRegistered(db, userId))) return "registration_required";
  return isNamed((await getProfile(db, userId))!.handle) ? null : "name_required";
}
for (const path of ["/works/:id/release", "/works/:id/parts/:day/release"])
  meRoutes.post(path, async (c, next) => {
    const why = await cannotPublish(c.env.DB, uid(c));
    if (why) return c.json({ error: why }, 403);
    await next();
  });

const WORK_COLUMNS = `w.id, w.title, w.synopsis, w.start_date, w.days, w.writing_direction, w.visibility,
  w.heading, w.indent, w.blank_lines, w.suspended_at IS NOT NULL AS suspended,
  w.dated, w.finished_at, w.written, w.chars, w.released, w.released_last, w.cover,
  (SELECT COALESCE(MIN(p.day), 0) FROM parts p WHERE p.work_id = w.id AND p.content <> '') AS first,
  (SELECT COALESCE(MAX(p.day), 0) FROM parts p WHERE p.work_id = w.id AND p.content <> '') AS last,
  (SELECT p.char_count FROM parts p WHERE p.work_id = w.id AND p.content <> '' ORDER BY p.day DESC LIMIT 1) AS last_chars,
  (SELECT COUNT(*) FROM cheers ch WHERE ch.work_id = w.id) AS cheers`;

/** はじめて出したとき、または、日付と結びつけない作品で書き足して出したときに、本棚の「新しく公開された順」の前へ出す。小さな直しでは動かさない */
const releasedAt = (now: string) => `CASE WHEN released_at IS NULL OR (char_count >= released_chars + ${CONFIG.bumpChars} AND NOT (SELECT w.dated FROM works w WHERE w.id = work_id)) THEN ${now} ELSE released_at END`;

function ownWork(db: D1Database, userId: string, id: string) {
  return db.prepare(`SELECT ${WORK_COLUMNS} FROM works w WHERE w.id = ? AND w.user_id = ?`).bind(id, userId).first<WorkRow>();
}

/** 表紙の「形-色」（画面の lib/cover.ts と合わせる）。空なら、おまかせ */
const isCover = (v: unknown): v is string => typeof v === "string" && /^((label|frame|band)-(ai|enji|uguisu|nibi|kuchiba|sumi|fuji|sakura))?$/.test(v);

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

/** 期間：長さ（period）と、はじめの日（start。なければ今日）。だめなら理由を返す */
function readPeriod(body: Record<string, unknown>, today: string): { start: string; days: number } | string {
  if (!isSpan(body.period)) return "invalid_period";
  const start = body.start ?? today;
  if (!isStart(start, today)) return "invalid_start_date";
  return { start, days: spanDays(start, body.period) };
}
const isStart = (v: unknown, today: string): v is string => isDate(v) && v >= "2020-01-01" && v <= `${yearOf(today) + 1}-12-31`;
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v;

/** 作品をはじめる。dated = true なら、第N日を暦の一日と結びつける */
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
  // はじめは「公開」。ただし、読まれるのは書き手が「公開する」を押した頁だけで、それまでは作品があることも見えない
  const vis = body.visibility ?? "public";
  if (!isVisibility(vis)) return badRequest(c, "invalid_visibility");

  const now = new Date();
  const period = readPeriod(body, localDate(now, profile.timezone));
  if (typeof period === "string") return badRequest(c, period);
  const dated = body.dated ?? false;
  if (typeof dated !== "boolean") return badRequest(c, "invalid_dated");

  // 圏外で始めた作品は、端末が鍵を付けて送ってくる。もう届いていれば、それを返す
  const key = body.client_key;
  if (key !== undefined && (typeof key !== "string" || !/^[0-9a-f]{32}$/.test(key))) return badRequest(c, "invalid_client_key");
  const id = key === undefined ? newId() : await workIdFor(userId, key);
  const made = key === undefined ? null : await ownWork(db, userId, id);
  if (made) return c.json({ work: made });
  const at = now.toISOString();
  const r = await db
    .prepare(
      `INSERT INTO works (id, user_id, title, synopsis, start_date, days, writing_direction, visibility, dated, heading, blank_lines, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paragraph', ?, ? WHERE (SELECT COUNT(*) FROM works WHERE user_id = ?) < ?
       ON CONFLICT (id) DO NOTHING`,
    )
    .bind(id, userId, texts.title ?? "", texts.synopsis ?? "", period.start, period.days, dir, vis, Number(dated), dated ? "day" : "none", at, at, userId, CONFIG.maxWorksPerUser)
    .run();
  const work = await ownWork(db, userId, id);
  if (r.meta.changes === 0 && !work) return badRequest(c, "too_many_works");
  return c.json({ work }, 201);
});

/** 何日に何字書いたか。すべての作品を、作品ごとに分けて返す（本人だけ） */
meRoutes.get("/days", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT d.date, d.chars, d.work_id, w.title FROM writing_days d JOIN works w ON w.id = d.work_id WHERE w.user_id = ? ORDER BY d.date, w.created_at`,
  )
    .bind(uid(c))
    .all<{ date: string; chars: number; work_id: string; title: string }>();
  return c.json({ days: results });
});

/** 作品と、書いた日の目次 */
meRoutes.get("/works/:id", async (c) => {
  const db = c.env.DB;
  const work = await ownWork(db, uid(c), c.req.param("id"));
  if (!work) return notFound(c);
  const { results } = await db
    .prepare(
      `SELECT day, char_count, revision, substr(content, 1, ?) AS opening, CASE WHEN instr(content, '見出し') THEN content END AS headed,
              CASE WHEN released_content IS NULL THEN 'written'
                   WHEN released_content <> content THEN 'changed' ELSE 'released' END AS state
         FROM parts WHERE work_id = ? ORDER BY day`,
    )
    .bind(CONFIG.openingChars, work.id)
    .all<{ day: number; char_count: number; revision: number; opening: string; headed: string | null; state: string }>();
  const days = await db.prepare(`SELECT date, chars FROM writing_days WHERE work_id = ? ORDER BY date`).bind(work.id).all<{ date: string; chars: number }>();
  return c.json({ work, parts: results.map(tocPart), days: days.results });
});

/** 題・あらすじ・文字の向き・公開設定・組みの決まり・書き終えたか */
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
  const cover = body.cover;
  if (cover !== undefined && !isCover(cover)) return badRequest(c, "invalid_cover");
  const finished = body.finished;
  if (finished !== undefined && typeof finished !== "boolean") return badRequest(c, "invalid_finished");
  const userId = uid(c);
  if (vis === "public") {
    const why = await cannotPublish(c.env.DB, userId);
    if (why) return c.json({ error: why }, 403);
  }
  const id = c.req.param("id");
  const now = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `UPDATE works SET title = COALESCE(?, title), synopsis = COALESCE(?, synopsis),
            writing_direction = COALESCE(?, writing_direction), visibility = COALESCE(?, visibility),
            heading = COALESCE(?, heading), indent = COALESCE(?, indent), blank_lines = COALESCE(?, blank_lines), cover = COALESCE(?, cover),
            finished_at = CASE ? WHEN 1 THEN COALESCE(finished_at, ?) WHEN 0 THEN NULL ELSE finished_at END, updated_at = ?
      WHERE id = ? AND user_id = ?`,
  )
    .bind(texts.title ?? null, texts.synopsis ?? null, dir ?? null, vis ?? null, heading ?? null, indent === undefined ? null : Number(indent), blank ?? null, cover ?? null, finished === undefined ? null : Number(finished), now, now, id, userId)
    .run();
  if (r.meta.changes === 0) return notFound(c);
  return c.json({ work: await ownWork(c.env.DB, userId, id) });
});

/**
 * 期間と、日付との結びつきを変える。書いた文は失わない。
 * - 結びついたまま期間だけ変える：書いた日付が変わらないよう、第N日の番号をずらす
 * - 結びつきを外す：書かなかった日を詰めて、第1回から振り直す
 * - 結びつける：第1回を第1日にする
 * 番号が変わる頁の版は、どの端末の版よりも新しくする（古い番号のまま書いていた端末は、別の頁を上書きせず「頁が二つあります」になる）
 */
meRoutes.put("/works/:id/period", async (c) => {
  const db = c.env.DB;
  const userId = uid(c);
  const work = await ownWork(db, userId, c.req.param("id"));
  if (!work) return notFound(c);
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  const today = localDate(new Date(), (await getProfile(db, userId))!.timezone);
  const period = body.period === undefined ? { start: work.start_date, days: work.days } : readPeriod(body, today);
  if (typeof period === "string") return badRequest(c, period);
  const dated = body.dated ?? !!work.dated;
  if (typeof dated !== "boolean") return badRequest(c, "invalid_dated");

  const { results } = await db.prepare(`SELECT day, 1 AS part FROM parts WHERE work_id = ?1 UNION ALL SELECT DISTINCT day, 0 FROM part_versions WHERE work_id = ?1 ORDER BY day`).bind(work.id).all<{ day: number; part: number }>();
  const days = results.filter((r) => r.part).map((r) => r.day);
  const map = new Map<number, number>();
  if (dated && work.dated) {
    const shift = daysBetween(period.start, work.start_date);
    for (const r of results) map.set(r.day, r.day + shift);
  } else if (!dated && work.dated) days.forEach((d, i) => map.set(d, i + 1));
  else for (const r of results) map.set(r.day, r.day);
  if (dated && days.length) {
    const last = Math.min(period.days, daysBetween(period.start, localDate(new Date(), EARLIEST_TZ)) + 1);
    if (days.some((d) => map.get(d)! < 1 || map.get(d)! > last)) return c.json({ error: "parts_outside" }, 409);
  }
  const moved = [...map].some(([a, b]) => a !== b);
  const now = new Date().toISOString();
  const json = JSON.stringify(Object.fromEntries([...map].filter(([, to]) => to >= 1)));
  const to = `json_extract(?1, '$."' || day || '"')`;
  try {
    await db.batch([
      ...(moved
        ? [
            // 使っていた番号の、いちばん新しい版を覚えておく
            db
              .prepare(
                `INSERT INTO part_tombstones (work_id, day, last_revision)
                 SELECT ?1, d.day, m.top + 1 FROM (SELECT day FROM parts WHERE work_id = ?1 UNION SELECT day FROM part_tombstones WHERE work_id = ?1) d,
                        (SELECT COALESCE(MAX(v), 0) AS top FROM (SELECT MAX(revision) AS v FROM parts WHERE work_id = ?1 UNION ALL SELECT MAX(last_revision) FROM part_tombstones WHERE work_id = ?1)) m
                 WHERE 1 ON CONFLICT (work_id, day) DO UPDATE SET last_revision = excluded.last_revision`,
              )
              .bind(work.id),
            db.prepare(`DELETE FROM part_versions WHERE work_id = ?2 AND ${to} IS NULL`).bind(json, work.id),
            // 番号がぶつからないよう、いったん負の数にしてから戻す
            ...["parts", "part_versions"].map((t) => db.prepare(`UPDATE ${t} SET day = -${to} WHERE work_id = ?2`).bind(json, work.id)),
            ...["parts", "part_versions"].map((t) => db.prepare(`UPDATE ${t} SET day = -day WHERE work_id = ? AND day < 0`).bind(work.id)),
            db.prepare(`UPDATE parts SET revision = (SELECT MAX(last_revision) FROM part_tombstones WHERE work_id = ?1) WHERE work_id = ?1`).bind(work.id),
            db.prepare(`UPDATE reports SET day = ${to} WHERE work_id = ?2 AND day IS NOT NULL`).bind(json, work.id),
          ]
        : []),
      ...(dated ? [] : [db.prepare(`UPDATE parts SET heading = NULL WHERE work_id = ? AND heading IN ('day_date', 'date')`).bind(work.id)]),
      db
        .prepare(
          `UPDATE works SET start_date = ?2, days = ?3, dated = ?4, updated_at = ?5,
                  heading = CASE WHEN ?4 = dated THEN heading WHEN ?4 THEN 'day' WHEN heading = 'day' THEN 'day' ELSE 'none' END,
                  released_last = (SELECT COALESCE(MAX(p.day), 0) FROM parts p WHERE p.work_id = ?1 AND p.released_content IS NOT NULL)
            WHERE id = ?1`,
        )
        .bind(work.id, period.start, period.days, Number(dated), now),
    ]);
  } catch {
    // 数えてから変えるまでのあいだに、別の端末が新しい頁を書いた
    return c.json({ error: "busy" }, 409);
  }
  return c.json({ work: await ownWork(db, userId, work.id), moved });
});

/** まとめて公開する。画面で見た版（revision）と同じ頁だけを出す */
meRoutes.post("/works/:id/release", async (c) => {
  const db = c.env.DB;
  const userId = uid(c);
  const work = await ownWork(db, userId, c.req.param("id"));
  if (!work) return notFound(c);
  const parts = (await readJson(c))?.parts;
  if (!Array.isArray(parts) || !parts.length || parts.length > CONFIG.maxParts || !parts.every((p) => Number.isInteger(p?.day) && isRevision(p?.revision))) return badRequest(c, "invalid_parts");
  const r = await db
    .prepare(
      `UPDATE parts SET released_content = content, released_chars = char_count, released_at = ${releasedAt("?1")}
        WHERE work_id = ?2 AND content <> '' AND (released_content IS NULL OR released_content <> content)
          AND revision = json_extract(?3, '$."' || day || '"')
        RETURNING day`,
    )
    .bind(new Date().toISOString(), work.id, JSON.stringify(Object.fromEntries(parts.map((p) => [p.day, p.revision]))))
    .all<{ day: number }>();
  return c.json({ released: r.results.length, work: await ownWork(db, userId, work.id) });
});

/** 作品をまるごと消す（元に戻せない。画面で確かめてから呼ぶ） */
meRoutes.delete("/works/:id", async (c) => {
  const db = c.env.DB;
  const work = await ownWork(db, uid(c), c.req.param("id"));
  if (!work) return notFound(c);
  await db.batch(deletingWork(db, work.id));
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

type Bounds = Pick<WorkRow, "id" | "start_date" | "days" | "dated">;
const lastDay = (w: Bounds) => (w.dated ? w.days : CONFIG.maxParts);

/** 自分の作品と、その中の日番号を確かめる。だめなら応答を返す */
async function target(c: Context<AppEnv, any>) {
  // 保存のたびに通るので、数の多い列は読まない
  const work = await c.env.DB.prepare(
    `SELECT id, start_date, days, dated, (SELECT timezone FROM profiles p WHERE p.user_id = works.user_id) AS timezone FROM works WHERE id = ? AND user_id = ?`,
  )
    .bind(c.req.param("id")!, uid(c))
    .first<Bounds & { timezone: string | null }>();
  if (!work) return { error: notFound(c) };
  const day = Number(c.req.param("day"));
  if (!Number.isInteger(day) || day < 1 || day > lastDay(work)) return { error: badRequest(c, "invalid_day") };
  return { work, day };
}

/** 未来の日はまだ書けない（旅行中などを考え、最も早いタイムゾーンを基準にする） */
function isFuture(work: Bounds, day: number): boolean {
  return !!work.dated && day > daysBetween(work.start_date, localDate(new Date(), EARLIEST_TZ)) + 1;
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

// ------------------------------------------------------------ 前の文

/**
 * 書き直す前の文を残す（自動保存のたびに残すと多すぎるので、次のどれかのときだけ）
 * - 前に残してから、または最後に保存してから、しばらくたっている
 * - 文が大きく減る（まちがって消したのかもしれない）
 */
function keepVersion(db: D1Database, workId: string, day: number, revision: number, next: { content: string; chars: number; now: string; always: boolean }) {
  return db
    .prepare(
      `INSERT INTO part_versions (work_id, day, revision, content, char_count, saved_at)
       SELECT p.work_id, p.day, p.revision, p.content, p.char_count, p.updated_at FROM parts p
        WHERE p.work_id = ?1 AND p.day = ?2 AND p.revision = ?3 AND p.content <> '' AND p.content <> ?4
          AND (?7 OR p.char_count - ?5 >= ${CONFIG.versionShrinkChars} OR ?5 * 2 < p.char_count
               OR (julianday(?6) - julianday(p.updated_at)) * 1440 >= ${CONFIG.versionEveryMinutes}
               OR COALESCE((SELECT (julianday(p.updated_at) - julianday(MAX(v.saved_at))) * 1440
                              FROM part_versions v WHERE v.work_id = ?1 AND v.day = ?2), ${CONFIG.versionEveryMinutes}) >= ${CONFIG.versionEveryMinutes})
       ON CONFLICT DO NOTHING`,
    )
    .bind(workId, day, revision, next.content, next.chars, next.now, Number(next.always));
}
const pruneVersions = (db: D1Database, workId: string, day: number) =>
  db
    .prepare(
      `DELETE FROM part_versions WHERE work_id = ?1 AND day = ?2 AND revision NOT IN
         (SELECT revision FROM part_versions WHERE work_id = ?1 AND day = ?2 ORDER BY revision DESC LIMIT ${CONFIG.maxVersionsPerPart})`,
    )
    .bind(workId, day);

meRoutes.get("/works/:id/parts/:day/versions", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const { results } = await c.env.DB.prepare(
    `SELECT revision, char_count, saved_at, substr(content, 1, 60) AS opening
       FROM part_versions WHERE work_id = ? AND day = ? ORDER BY revision DESC`,
  )
    .bind(t.work.id, t.day)
    .all();
  return c.json({ versions: results });
});

meRoutes.get("/works/:id/parts/:day/versions/:revision", async (c) => {
  const t = await target(c);
  if (t.error) return t.error;
  const v = await c.env.DB.prepare(`SELECT revision, content, char_count, saved_at FROM part_versions WHERE work_id = ? AND day = ? AND revision = ?`)
    .bind(t.work.id, t.day, Number(c.req.param("revision")))
    .first();
  return v ? c.json({ version: v }) : notFound(c);
});

// ------------------------------------------------------------ 書き出しと復元

/** 作品まるごと（書き出し・バックアップ・圏外で開くための控え） */
meRoutes.get("/works/:id/export", async (c) => {
  const work = await ownWork(c.env.DB, uid(c), c.req.param("id"));
  if (!work) return notFound(c);
  const { results } = await c.env.DB.prepare(
    `SELECT day, content, char_count, revision, released_content, heading, updated_at FROM parts WHERE work_id = ? ORDER BY day`,
  )
    .bind(work.id)
    .all<PartRow>();
  return c.json({ work, parts: results.map(partView) });
});

/**
 * バックアップから作品を戻す。いつも新しい作品として足し、いまある作品には触らない。
 * 公開の状態は戻さない（知らないうちに公開されないように、非公開で始める）
 */
meRoutes.post("/works/restore", async (c) => {
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  const texts = workTexts(body);
  if (typeof texts === "string") return badRequest(c, texts);
  const { start_date: start, days, writing_direction: dir, heading, indent, blank_lines: blank } = body;
  // 表紙を選べるようになる前のバックアップには cover がない
  const cover = body.cover ?? "";
  if (!isCover(cover)) return badRequest(c, "invalid_cover");
  // 日付との結びつきができる前のバックアップには dated がない
  const dated = body.dated ?? true;
  if (typeof dated !== "boolean") return badRequest(c, "invalid_dated");
  if (!isStart(start, localDate(new Date(), EARLIEST_TZ))) return badRequest(c, "invalid_start_date");
  if (!isSpanDays(days)) return badRequest(c, "invalid_days");
  if (!isDirection(dir)) return badRequest(c, "invalid_direction");
  if (!isHeading(heading)) return badRequest(c, "invalid_heading");
  if (blank !== "literal" && blank !== "paragraph") return badRequest(c, "invalid_blank_lines");
  const userId = uid(c);
  const id = newId();
  const now = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `INSERT INTO works (id, user_id, title, synopsis, start_date, days, writing_direction, dated, heading, indent, blank_lines, cover, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM works WHERE user_id = ?) < ?`,
  )
    .bind(id, userId, texts.title ?? "", texts.synopsis ?? "", start, days, dir, Number(dated), heading, indent ? 1 : 0, blank, cover, now, now, userId, CONFIG.maxWorksPerUser)
    .run();
  if (r.meta.changes === 0) return badRequest(c, "too_many_works");
  return c.json({ work: await ownWork(c.env.DB, userId, id) }, 201);
});

/** 戻した作品に、日ごとの文を入れる（長い作品は何度かに分けて送る）。もう文のある日には触らない */
meRoutes.post("/works/:id/restore", async (c) => {
  const db = c.env.DB;
  const work = await ownWork(db, uid(c), c.req.param("id"));
  if (!work) return notFound(c);
  const parts = (await readJson(c))?.parts;
  if (!Array.isArray(parts) || !parts.length || parts.length > CONFIG.maxRestoreParts) return badRequest(c, "invalid_parts");
  const now = new Date().toISOString();
  const inserts: D1PreparedStatement[] = [];
  for (const p of parts as Record<string, unknown>[]) {
    const day = p?.day;
    if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > lastDay(work)) return badRequest(c, "invalid_day");
    if (isFuture(work, day)) return badRequest(c, "future_day");
    if (typeof p.content !== "string") return badRequest(c, "invalid_content");
    if (p.content.length > CONFIG.maxEntryCodeUnits) return badRequest(c, "too_long");
    const content = normalizeContent(p.content);
    if (countChars(content) > CONFIG.maxEntryChars) return badRequest(c, "too_long");
    const heading = p.heading ?? null;
    if (heading !== null && !isHeading(heading)) return badRequest(c, "invalid_heading");
    if (!content) continue;
    inserts.push(
      db
        .prepare(
          `INSERT INTO parts (work_id, day, content, char_count, revision, heading, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?, ?) ON CONFLICT DO NOTHING`,
        )
        .bind(work.id, day, content, countBody(content), heading, now, now),
    );
  }
  if (inserts.length) await db.batch(inserts);
  return c.json({ restored: inserts.length });
});

// ------------------------------------------------------------ 保存

/**
 * 書いた日の字数に、前の文との差を足す。文を書きかえる直前に、同じ条件（where：parts の列。値は ?5 から）で、同じ batch に入れる
 */
const countDay = (db: D1Database, workId: string, day: number, date: string, chars: number, where: string, ...values: unknown[]) =>
  db
    .prepare(
      `INSERT INTO writing_days (work_id, date, chars)
       SELECT work_id, ?3, ?4 - char_count FROM parts WHERE work_id = ?1 AND day = ?2 AND ${where}
       ON CONFLICT (work_id, date) DO UPDATE SET chars = chars + excluded.chars`,
    )
    .bind(workId, day, date, chars, ...values);
/** 書いた日。圏外で書いた文はあとから届くので、端末が覚えていた時刻を使う（先の時刻や、古すぎる時刻は信じない） */
function writtenOn(at: unknown, timezone: string | null) {
  const now = Date.now();
  return localDate(new Date(typeof at === "number" && at <= now && at > now - 366 * 86_400_000 ? at : now), timezone ?? "Asia/Tokyo");
}

/**
 * 手元の文の保存（自動保存もここ）。読者に見える文は変わらない。
 * - base_revision = 0 は新規。既にあれば 409。それ以外は版が一致するときだけ更新する。
 * - 書き直す前の文は、ときどき残しておく（keepVersion）。keep = true なら必ず残す。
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
  const date = writtenOn(body.written_at, work.timezone);
  let changed: number;
  if (baseRev === 0) {
    // 以前この日を消していれば、版番号はその続きから（古い端末の版番号と重ならないように）
    const [, r] = await db.batch([
      db
        .prepare(
          `INSERT INTO writing_days (work_id, date, chars)
           SELECT ?1, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM parts WHERE work_id = ?1 AND day = ?2)
           ON CONFLICT (work_id, date) DO UPDATE SET chars = chars + excluded.chars`,
        )
        .bind(work.id, day, date, chars),
      db.prepare(
        `INSERT INTO parts (work_id, day, content, char_count, revision, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4,
                 COALESCE((SELECT last_revision FROM part_tombstones WHERE work_id = ?1 AND day = ?2), 0) + 1, ?5, ?5)
         ON CONFLICT DO NOTHING`,
      )
      .bind(work.id, day, content, chars, now),
    ]);
    changed = r!.meta.changes;
  } else {
    const [, , r] = await db.batch([
      countDay(db, work.id, day, date, chars, `revision = ?5 AND content <> ?6 AND (?6 <> '' OR released_content IS NOT NULL)`, baseRev, content),
      keepVersion(db, work.id, day, baseRev, { content, chars, now, always: body.keep === true }),
      db
        .prepare(
          `UPDATE parts SET content = ?, char_count = ?, revision = revision + 1, updated_at = ?
            WHERE work_id = ? AND day = ? AND revision = ? AND (? <> '' OR released_content IS NOT NULL)`,
        )
        .bind(content, chars, now, work.id, day, baseRev, content),
      pruneVersions(db, work.id, day),
    ]);
    changed = r!.meta.changes;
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
  const [, , , r] = await db.batch([
    countDay(db, t.work.id, t.day, writtenOn(undefined, t.work.timezone), 0, `revision = ?5 AND released_content IS NULL`, rev),
    keepVersion(db, t.work.id, t.day, rev, { content: "", chars: 0, now: new Date().toISOString(), always: true }),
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
      `UPDATE parts SET released_content = content, released_chars = char_count, released_at = ${releasedAt("?")}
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
