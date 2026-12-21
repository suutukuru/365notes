import { Hono } from "hono";
import { CONFIG } from "../config";
import type { AppEnv } from "../env";
import { isValidDate, isValidYear } from "../lib/dates";
import { badRequest, notFound } from "../lib/http";
import { randomUnit } from "../lib/ids";
import { excerpt } from "../lib/text";

/**
 * 公開側の API。
 *
 * 原則：ここにあるすべてのクエリは、閲覧者が誰であっても（本人であっても）
 * `visibility = 'public'` の集合だけから結果を導く。本人用の表示は /api/me を使う。
 * これにより、応答がキャッシュされても非公開情報は含まれず、
 * 件数・日付・前後関係からも非公開投稿の存在を推測できない。
 *
 * 返すフィールドは許可リスト方式（下の publicEntryView）。updated_at / published_at /
 * revision / 内部 ID は返さない（推敲や公開切替の履歴を悟らせない）。
 */
export const publicRoutes = new Hono<AppEnv>();

interface PublicEntryRow {
  entry_date: string;
  content: string;
  char_count: number;
  writing_direction: "vertical" | "horizontal";
  recorded_date: string;
  handle: string;
  display_name: string;
}

function publicEntryView(r: PublicEntryRow) {
  return {
    date: r.entry_date,
    content: r.content,
    char_count: r.char_count,
    writing_direction: r.writing_direction,
    /** 後日記録のときだけ記録日を返す */
    recorded_date: r.recorded_date !== r.entry_date ? r.recorded_date : null,
    author: { handle: r.handle, display_name: r.display_name },
  };
}

const PUBLIC_ENTRY_COLUMNS = `e.entry_date, e.content, e.char_count, e.writing_direction, e.recorded_date,
                              p.handle, p.display_name`;

async function findUser(db: D1Database, handle: string) {
  if (!CONFIG.handlePattern.test(handle.toLowerCase())) return null;
  return db
    .prepare(`SELECT user_id, handle, display_name, bio FROM profiles WHERE handle = ?`)
    .bind(handle)
    .first<{ user_id: string; handle: string; display_name: string; bio: string }>();
}

/** 公開プロフィールと、公開投稿のある年だけの本棚 */
publicRoutes.get("/users/:handle", async (c) => {
  const u = await findUser(c.env.DB, c.req.param("handle"));
  if (!u) return notFound(c);
  const { results } = await c.env.DB.prepare(
    `SELECT CAST(substr(entry_date, 1, 4) AS INTEGER) AS year, COUNT(*) AS entries
       FROM entries
      WHERE user_id = ? AND visibility = 'public'
      GROUP BY year ORDER BY year DESC`,
  )
    .bind(u.user_id)
    .all<{ year: number; entries: number }>();
  return c.json({
    user: { handle: u.handle, display_name: u.display_name, bio: u.bio },
    books: results,
  });
});

/** 最近公開された投稿（対象日の新しい順・抜粋）。公開集合からのみ導く */
publicRoutes.get("/users/:handle/recent", async (c) => {
  const u = await findUser(c.env.DB, c.req.param("handle"));
  if (!u) return notFound(c);
  const { results } = await c.env.DB.prepare(
    `SELECT ${PUBLIC_ENTRY_COLUMNS}
       FROM entries e JOIN profiles p ON p.user_id = e.user_id
      WHERE e.user_id = ? AND e.visibility = 'public'
      ORDER BY e.entry_date DESC LIMIT ?`,
  )
    .bind(u.user_id, CONFIG.recentLimit)
    .all<PublicEntryRow>();
  return c.json({
    entries: results.map((r) => {
      const v = publicEntryView(r);
      return { ...v, content: excerpt(v.content, CONFIG.excerptChars) };
    }),
  });
});

/** 公開投稿のある日付だけのカレンダー */
publicRoutes.get("/users/:handle/calendar/:year", async (c) => {
  const year = Number(c.req.param("year"));
  if (!isValidYear(year)) return badRequest(c, "invalid_year");
  const u = await findUser(c.env.DB, c.req.param("handle"));
  if (!u) return notFound(c);
  const { results } = await c.env.DB.prepare(
    `SELECT entry_date FROM entries
      WHERE user_id = ? AND visibility = 'public' AND entry_date BETWEEN ? AND ?
      ORDER BY entry_date`,
  )
    .bind(u.user_id, `${year}-01-01`, `${year}-12-31`)
    .all<{ entry_date: string }>();
  return c.json({ year, days: results.map((r) => r.entry_date) });
});

/** 公開投稿の本文と、前後の公開投稿の日付（年をまたいで辿れる） */
publicRoutes.get("/users/:handle/entries/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const db = c.env.DB;
  const u = await findUser(db, c.req.param("handle"));
  if (!u) return notFound(c);
  const [entry, prev, next] = await Promise.all([
    db.prepare(
      `SELECT ${PUBLIC_ENTRY_COLUMNS}
         FROM entries e JOIN profiles p ON p.user_id = e.user_id
        WHERE e.user_id = ? AND e.entry_date = ? AND e.visibility = 'public'`,
    ).bind(u.user_id, date).first<PublicEntryRow>(),
    db.prepare(
      `SELECT entry_date FROM entries
        WHERE user_id = ? AND visibility = 'public' AND entry_date < ?
        ORDER BY entry_date DESC LIMIT 1`,
    ).bind(u.user_id, date).first<{ entry_date: string }>(),
    db.prepare(
      `SELECT entry_date FROM entries
        WHERE user_id = ? AND visibility = 'public' AND entry_date > ?
        ORDER BY entry_date ASC LIMIT 1`,
    ).bind(u.user_id, date).first<{ entry_date: string }>(),
  ]);
  if (!entry) return notFound(c);
  return c.json({
    entry: publicEntryView(entry),
    prev: prev?.entry_date ?? null,
    next: next?.entry_date ?? null,
  });
});

/** 同じ日（投稿対象日）に書かれた、他の人の公開投稿。人気順にはせず毎回シャッフル */
publicRoutes.get("/days/:date", async (c) => {
  const date = c.req.param("date");
  if (!isValidDate(date)) return badRequest(c, "invalid_date");
  const viewer = c.get("viewer");
  const { results } = await c.env.DB.prepare(
    `SELECT ${PUBLIC_ENTRY_COLUMNS}
       FROM entries e JOIN profiles p ON p.user_id = e.user_id
      WHERE e.entry_date = ? AND e.visibility = 'public' AND e.user_id <> ?
      ORDER BY random() LIMIT ?`,
  )
    .bind(date, viewer?.userId ?? "", CONFIG.sameDayLimit)
    .all<PublicEntryRow>();
  return c.json({
    date,
    entries: results.map((r) => {
      const v = publicEntryView(r);
      return { ...v, content: excerpt(v.content, CONFIG.excerptChars) };
    }),
  });
});

/**
 * ランダムな公開投稿（自分のものは除く）。
 * 各投稿に保存した乱数 rand を使い、部分インデックスで 1 件だけ引く（全件走査しない）。
 * 公開投稿ごとの当選確率は厳密には一様でない（rand の間隔に比例）が、投稿数が増えるほど一様に近づく。
 */
publicRoutes.get("/random", async (c) => {
  const viewer = c.get("viewer");
  const r = randomUnit();
  const exclude = viewer?.userId ?? "";
  const sql = (op: ">=" | "<") =>
    `SELECT ${PUBLIC_ENTRY_COLUMNS}
       FROM entries e JOIN profiles p ON p.user_id = e.user_id
      WHERE e.visibility = 'public' AND e.rand ${op} ? AND e.user_id <> ?
      ORDER BY e.rand ${op === ">=" ? "ASC" : "DESC"} LIMIT 1`;
  const row =
    (await c.env.DB.prepare(sql(">=")).bind(r, exclude).first<PublicEntryRow>()) ??
    (await c.env.DB.prepare(sql("<")).bind(r, exclude).first<PublicEntryRow>());
  if (!row) return c.json({ entry: null });
  return c.json({ entry: publicEntryView(row) });
});
