import { Hono } from "hono";
import { CONFIG } from "../config";
import type { AppEnv } from "../env";
import { isValidDate, isValidTimeZone, isValidYear, localDate, yearOf } from "../lib/dates";

/** 世界で最も早く日付が変わるタイムゾーン。これより先の日付は誰にとっても未来 */
const EARLIEST_TZ = "Etc/GMT-14";
import { badRequest, notFound, readJson } from "../lib/http";
import { newId, randomUnit } from "../lib/ids";
import { countChars, normalizeContent } from "../lib/text";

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

interface EntryRow {
  entry_date: string;
  content: string;
  char_count: number;
  visibility: Visibility;
  writing_direction: Direction;
  revision: number;
  created_at: string;
  recorded_date: string;
  updated_at: string;
}

interface DraftRow {
  entry_date: string;
  content: string;
  writing_direction: Direction;
  base_revision: number;
  draft_revision: number;
  updated_at: string;
}

const isDirection = (v: unknown): v is Direction => v === "vertical" || v === "horizontal";
const isVisibility = (v: unknown): v is Visibility => v === "public" || v === "private";
const isRevision = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function entryView(e: EntryRow) {
  return {
    date: e.entry_date,
    content: e.content,
    char_count: e.char_count,
    visibility: e.visibility,
    writing_direction: e.writing_direction,
    revision: e.revision,
    created_at: e.created_at,
    recorded_date: e.recorded_date,
    late: e.recorded_date !== e.entry_date,
    updated_at: e.updated_at,
  };
}

function draftView(d: DraftRow) {
  return {
    date: d.entry_date,
    content: d.content,
    writing_direction: d.writing_direction,
    base_revision: d.base_revision,
    draft_revision: d.draft_revision,
    updated_at: d.updated_at,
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

/** 本棚：本（年）ごとの投稿数 */
meRoutes.get("/books", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT b.year AS year,
            COUNT(e.id) AS entries,
            COALESCE(SUM(e.visibility = 'public'), 0) AS public_entries,
            COALESCE(SUM(e.char_count), 0) AS chars
       FROM books b LEFT JOIN entries e ON e.book_id = b.id
      WHERE b.user_id = ?
      GROUP BY b.year
      ORDER BY b.year DESC`,
  )
    .bind(uid(c))
    .all<{ year: number; entries: number; public_entries: number; chars: number }>();
  return c.json({ books: results });
});

/** 自分の年間カレンダー：公開・非公開・下書きの日付 */
meRoutes.get("/calendar/:year", async (c) => {
  const year = Number(c.req.param("year"));
  if (!isValidYear(year)) return badRequest(c, "invalid_year");
  const userId = uid(c);
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const [entries, drafts] = await c.env.DB.batch<{ entry_date: string; visibility?: Visibility }>([
    c.env.DB.prepare(
      `SELECT entry_date, visibility FROM entries
        WHERE user_id = ? AND entry_date BETWEEN ? AND ? ORDER BY entry_date`,
    ).bind(userId, from, to),
    c.env.DB.prepare(
      `SELECT entry_date FROM entry_drafts
        WHERE user_id = ? AND entry_date BETWEEN ? AND ? ORDER BY entry_date`,
    ).bind(userId, from, to),
  ]);
  return c.json({
    year,
    days: entries!.results.map((r) => ({ date: r.entry_date, visibility: r.visibility })),
    drafts: drafts!.results.map((r) => r.entry_date),
  });
});

async function loadOwnEntry(db: D1Database, userId: string, date: string) {
  return db
    .prepare(
      `SELECT entry_date, content, char_count, visibility, writing_direction, revision,
              created_at, recorded_date, updated_at
         FROM entries WHERE user_id = ? AND entry_date = ?`,
    )
    .bind(userId, date)
    .first<EntryRow>();
}

async function loadOwnDraft(db: D1Database, userId: string, date: string) {
  return db
    .prepare(
      `SELECT entry_date, content, writing_direction, base_revision, draft_revision, updated_at
         FROM entry_drafts WHERE user_id = ? AND entry_date = ?`,
    )
    .bind(userId, date)
    .first<DraftRow>();
}

/**
 * 本を開く演出でちらっと見せる頁：その年の、date より前に書いた日から均等に最大12日。
 * 本人だけの情報（非公開も含む）。本文は頭だけを返す。
 */
meRoutes.get("/glimpses/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const { results } = await c.env.DB.prepare(
    `WITH r AS (
       SELECT entry_date, substr(content, 1, 160) AS text, writing_direction,
              ROW_NUMBER() OVER (ORDER BY entry_date) AS i, COUNT(*) OVER () AS n
         FROM entries WHERE user_id = ? AND entry_date >= ? AND entry_date < ?
     )
     SELECT entry_date AS date, text, writing_direction FROM r
      WHERE n <= 12 OR (i * 12) / n <> ((i - 1) * 12) / n
      ORDER BY entry_date`,
  )
    .bind(uid(c), `${yearOf(date)}-01-01`, date)
    .all<{ date: string; text: string; writing_direction: Direction }>();
  return c.json({ pages: results });
});

/** 自分の投稿（本文・下書き・前後） */
meRoutes.get("/entries/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const userId = uid(c);
  const db = c.env.DB;
  const [entry, draft, prev, next] = await Promise.all([
    loadOwnEntry(db, userId, date),
    loadOwnDraft(db, userId, date),
    db.prepare(`SELECT entry_date FROM entries WHERE user_id = ? AND entry_date < ? ORDER BY entry_date DESC LIMIT 1`)
      .bind(userId, date).first<{ entry_date: string }>(),
    db.prepare(`SELECT entry_date FROM entries WHERE user_id = ? AND entry_date > ? ORDER BY entry_date ASC LIMIT 1`)
      .bind(userId, date).first<{ entry_date: string }>(),
  ]);
  return c.json({
    entry: entry && entryView(entry),
    draft: draft && draftView(draft),
    prev: prev?.entry_date ?? null,
    next: next?.entry_date ?? null,
  });
});

/** 未来の日付には書けない（旅行中などを考え、最も早いタイムゾーンを基準にする） */
function isFuture(date: string): boolean {
  return date > localDate(new Date(), EARLIEST_TZ);
}

function validateContent(raw: unknown): { content: string; chars: number } | string {
  if (typeof raw !== "string") return "invalid_content";
  if (raw.length > CONFIG.maxEntryCodeUnits) return "too_long";
  const content = normalizeContent(raw);
  const chars = countChars(content);
  if (chars > CONFIG.maxEntryChars) return "too_long";
  return { content, chars };
}

/**
 * 下書きの自動保存。
 * base_draft_revision が一致しないときは別端末で書かれているので 409 を返す（上書きしない）。
 */
meRoutes.put("/drafts/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  const userId = uid(c);
  if (isFuture(date)) return badRequest(c, "future_date");

  const v = validateContent(body.content);
  if (typeof v === "string") return badRequest(c, v);
  const dir = body.writing_direction;
  if (!isDirection(dir)) return badRequest(c, "invalid_direction");
  const baseRev = body.base_revision;
  const baseDraftRev = body.base_draft_revision;
  if (!isRevision(baseRev) || !isRevision(baseDraftRev)) return badRequest(c, "invalid_revision");

  const now = new Date().toISOString();
  const db = c.env.DB;
  const r =
    baseDraftRev === 0
      ? await db
          .prepare(
            `INSERT INTO entry_drafts (user_id, entry_date, content, writing_direction, base_revision, draft_revision, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, ?) ON CONFLICT DO NOTHING`,
          )
          .bind(userId, date, v.content, dir, baseRev, now)
          .run()
      : await db
          .prepare(
            `UPDATE entry_drafts
                SET content = ?, writing_direction = ?, base_revision = ?, draft_revision = draft_revision + 1, updated_at = ?
              WHERE user_id = ? AND entry_date = ? AND draft_revision = ?`,
          )
          .bind(v.content, dir, baseRev, now, userId, date, baseDraftRev)
          .run();

  if (r.meta.changes === 0) {
    const [entry, draft] = await Promise.all([loadOwnEntry(db, userId, date), loadOwnDraft(db, userId, date)]);
    return c.json({ error: "conflict", entry: entry && entryView(entry), draft: draft && draftView(draft) }, 409);
  }
  return c.json({ draft_revision: baseDraftRev + 1, updated_at: now, char_count: v.chars });
});

/** 下書きを破棄 */
meRoutes.delete("/drafts/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  await c.env.DB.prepare(`DELETE FROM entry_drafts WHERE user_id = ? AND entry_date = ?`).bind(uid(c), date).run();
  return c.body(null, 204);
});

/**
 * 綴じる（本文の作成・更新）。
 * - base_revision = 0 は新規。既にあれば 409。
 * - それ以外は revision が一致するときだけ更新（別端末での更新を上書きしない）。
 * - created_at / recorded_date は最初に綴じたときに確定し、以後変えない。
 */
meRoutes.put("/entries/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const body = await readJson(c);
  if (!body) return badRequest(c, "invalid_body");
  const userId = uid(c);
  const db = c.env.DB;
  const profile = (await getProfile(db, userId))!;
  // 記録日はプロフィールのタイムゾーンで確定する（リクエストで操作させない）
  const tz = profile.timezone;
  const nowDate = new Date();
  const today = localDate(nowDate, tz);
  if (isFuture(date)) return badRequest(c, "future_date");

  const v = validateContent(body.content);
  if (typeof v === "string") return badRequest(c, v);
  if (v.chars === 0) return badRequest(c, "empty_content");
  const dir = body.writing_direction;
  if (!isDirection(dir)) return badRequest(c, "invalid_direction");
  const baseRev = body.base_revision;
  if (!isRevision(baseRev)) return badRequest(c, "invalid_revision");
  const baseDraftRev = body.base_draft_revision ?? 0;
  if (!isRevision(baseDraftRev)) return badRequest(c, "invalid_revision");
  // 公開設定は新規作成時のみ受け付ける。既存投稿の切り替えは PATCH /visibility に限定し、
  // 古い端末からの保存が「とじた」投稿を再びひらいてしまうことを防ぐ
  const vis = body.visibility;
  if (vis !== undefined && !isVisibility(vis)) return badRequest(c, "invalid_visibility");
  if (vis !== undefined && baseRev !== 0) return badRequest(c, "visibility_on_update");

  const now = nowDate.toISOString();
  // 新規のとき：以前この日の頁を消していれば、版番号はその続きから（古い端末の版番号と重ならないように）
  const tomb =
    baseRev === 0
      ? await db
          .prepare(`SELECT last_revision FROM entry_tombstones WHERE user_id = ? AND entry_date = ?`)
          .bind(userId, date)
          .first<{ last_revision: number }>()
      : null;
  const newRev = baseRev === 0 ? (tomb?.last_revision ?? 0) + 1 : baseRev + 1;
  // 綴じた下書きだけを消す。別端末で更に書き進められた下書き（draft_revision が違う）は残す。
  // 本文の更新に成功したときだけ消えるよう、同じ batch 内で結果を確かめる
  const deleteDraft = db
    .prepare(
      `DELETE FROM entry_drafts
        WHERE user_id = ? AND entry_date = ? AND draft_revision = ?
          AND EXISTS (SELECT 1 FROM entries WHERE user_id = ? AND entry_date = ? AND revision = ? AND updated_at = ?)`,
    )
    .bind(userId, date, baseDraftRev, userId, date, newRev, now);
  let changed: number;

  if (baseRev === 0) {
    const visibility: Visibility = vis ?? "private";
    const results = await db.batch([
      db.prepare(`INSERT INTO books (id, user_id, year, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`)
        .bind(newId(), userId, yearOf(date), now),
      db.prepare(
        `INSERT INTO entries (id, book_id, user_id, entry_date, content, char_count, visibility, writing_direction,
                              revision, rand, created_at, recorded_date, recorded_tz, updated_at, published_at)
         SELECT ?, b.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           FROM books b WHERE b.user_id = ? AND b.year = ?
         ON CONFLICT DO NOTHING`,
      ).bind(
        newId(), userId, date, v.content, v.chars, visibility, dir, newRev, randomUnit(),
        now, today, tz, now, visibility === "public" ? now : null,
        userId, yearOf(date),
      ),
      deleteDraft,
    ]);
    changed = results[1]!.meta.changes;
  } else {
    const [r] = await db.batch([
      db.prepare(
        `UPDATE entries
            SET content = ?, char_count = ?, writing_direction = ?, revision = ?, updated_at = ?
          WHERE user_id = ? AND entry_date = ? AND revision = ?`,
      ).bind(v.content, v.chars, dir, newRev, now, userId, date, baseRev),
      deleteDraft,
    ]);
    changed = r!.meta.changes;
  }

  if (changed === 0) {
    const [entry, draft] = await Promise.all([loadOwnEntry(db, userId, date), loadOwnDraft(db, userId, date)]);
    return c.json({ error: "conflict", entry: entry && entryView(entry), draft: draft && draftView(draft) }, 409);
  }

  const [entry, draft] = await Promise.all([loadOwnEntry(db, userId, date), loadOwnDraft(db, userId, date)]);
  return c.json({ entry: entryView(entry!), draft: draft && draftView(draft) });
});

/** ひらく／とじる */
meRoutes.patch("/entries/:date/visibility", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const body = await readJson(c);
  const vis = body?.visibility;
  if (!isVisibility(vis)) return badRequest(c, "invalid_visibility");
  const userId = uid(c);
  const now = new Date().toISOString();
  const r = await c.env.DB.prepare(
    `UPDATE entries
        SET published_at = CASE WHEN ? = 'public' AND visibility <> 'public' THEN ? ELSE published_at END,
            visibility = ?
      WHERE user_id = ? AND entry_date = ?`,
  )
    .bind(vis, now, vis, userId, date)
    .run();
  if (r.meta.changes === 0) return notFound(c);
  const entry = (await loadOwnEntry(c.env.DB, userId, date))!;
  return c.json({ entry: entryView(entry) });
});

/**
 * 削除（本文と下書き）。本（年）は残す。
 * ?revision=N を付けると、その版のときだけ消す（頁を空にした自動保存が、別端末の新しい本文を消さないように）。
 */
meRoutes.delete("/entries/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const userId = uid(c);
  const db = c.env.DB;
  const revParam = c.req.query("revision");
  if (revParam !== undefined) {
    const rev = Number(revParam);
    if (!isRevision(rev) || rev === 0) return badRequest(c, "invalid_revision");
    const [, r] = await db.batch([
      db.prepare(
        `INSERT INTO entry_tombstones (user_id, entry_date, last_revision)
         SELECT user_id, entry_date, revision FROM entries WHERE user_id = ? AND entry_date = ? AND revision = ?
         ON CONFLICT (user_id, entry_date) DO UPDATE SET last_revision = excluded.last_revision`,
      ).bind(userId, date, rev),
      db.prepare(`DELETE FROM entries WHERE user_id = ? AND entry_date = ? AND revision = ?`).bind(userId, date, rev),
      db.prepare(
        `DELETE FROM entry_drafts WHERE user_id = ? AND entry_date = ?
           AND NOT EXISTS (SELECT 1 FROM entries WHERE user_id = ? AND entry_date = ?)`,
      ).bind(userId, date, userId, date),
    ]);
    if (r!.meta.changes === 0) {
      const [entry, draft] = await Promise.all([loadOwnEntry(db, userId, date), loadOwnDraft(db, userId, date)]);
      // 既に無いなら、消えている状態は同じなので成功とする
      if (entry) return c.json({ error: "conflict", entry: entryView(entry), draft: draft && draftView(draft) }, 409);
    }
    return c.body(null, 204);
  }
  await db.batch([
    db.prepare(
      `INSERT INTO entry_tombstones (user_id, entry_date, last_revision)
       SELECT user_id, entry_date, revision FROM entries WHERE user_id = ? AND entry_date = ?
       ON CONFLICT (user_id, entry_date) DO UPDATE SET last_revision = excluded.last_revision`,
    ).bind(userId, date),
    db.prepare(`DELETE FROM entries WHERE user_id = ? AND entry_date = ?`).bind(userId, date),
    db.prepare(`DELETE FROM entry_drafts WHERE user_id = ? AND entry_date = ?`).bind(userId, date),
  ]);
  return c.body(null, 204);
});
