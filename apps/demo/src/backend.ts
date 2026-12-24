/**
 * お試し版の「サーバー」。本番と同じ API のルート（apps/api/src/routes）を、
 * ブラウザの中の SQLite（sql.js）の上で動かす。
 * - ログインは仮のもの（いつでも「あなた」としてログインできる）
 * - 自分の作品とプロフィールだけを、この端末（と、使えればアーティファクトの保存場所）に残す
 */
import { Hono } from "hono";
import initSqlJs, { type Database, type SqlJsStatic } from "sql.js/dist/sql-wasm-browser.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm";
import schema from "../../api/migrations/0001_init.sql";
import tombstones from "../../api/migrations/0002_entry_tombstones.sql";
import worksMigration from "../../api/migrations/0003_works.sql";
import typesetting from "../../api/migrations/0004_typesetting.sql";
import partVersions from "../../api/migrations/0005_part_versions.sql";
import reports from "../../api/migrations/0006_reports.sql";
import notices from "../../api/migrations/0008_notices.sql";
import untied from "../../api/migrations/0009_untied.sql";
import passkeys from "../../api/migrations/0010_passkeys.sql";
import writingDays from "../../api/migrations/0011_writing_days.sql";
import covers from "../../api/migrations/0012_covers.sql";
import { guestProfile, isRegistered } from "../../api/src/lib/account";
import departed from "../../api/migrations/0007_departed.sql";
import type { AppEnv } from "../../api/src/env";
import { adminRoutes } from "../../api/src/routes/admin";
import { meRoutes } from "../../api/src/routes/me";
import { publicRoutes } from "../../api/src/routes/public";
import { d1 } from "./d1";
import { PEOPLE } from "./seed";

export const ME = "demo-me";
/** 登録せずに書いているところを試すための、もう一人の「あなた」。書いたものは、保存するときに「あなた」の本としてまとめる */
const GUEST = "demo-guest";
const LS_KEY = "365notes-demo:v2";
/** 日記だったころの保存。読むだけで、書きかえない */
const OLD_KEY = "365notes-demo:v1";

/** 前の文。場所を取るので、この端末にだけ、頁ごとに新しい10個まで残す */
const VERSIONS_KEY = "365notes-demo:versions";

type Row = Record<string, unknown>;
/** 残しておく表（自分の分だけ） */
const TABLES = ["works", "parts", "part_tombstones", "writing_days", "cheers", "notices"] as const;
export type Saved = { v: 2; savedAt: number; signedIn: boolean; profile: Row | null } & Record<(typeof TABLES)[number], Row[]>;
/** 日記だったころの形 */
type SavedV1 = { v: 1; savedAt: number; signedIn: boolean; profile: Row | null; books: Row[]; entries: Row[]; drafts: Row[] };

let SQL: SqlJsStatic;
let db: Database;
/** 開き直せば、いつも「あなた」として入っている（ログアウトしたまま戻れなくならないように、保存からは戻さない） */
let signedIn = true;
let viewer = ME;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(s: Saved) => void>();

/** 保存が必要になったときに呼ばれる先（アーティファクトの保存場所への同期など） */
export const onSaved = (f: (s: Saved) => void) => listeners.add(f);

function rows(d: Database, sql: string, ...args: (string | number)[]) {
  const st = d.prepare(sql);
  st.bind(args);
  const out: Row[] = [];
  while (st.step()) out.push(st.getAsObject() as Row);
  st.free();
  return out;
}

function insert(d: Database, table: string, r: Row) {
  const keys = Object.keys(r);
  d.run(
    `INSERT OR REPLACE INTO ${table} (${keys.map((k) => `"${k}"`).join(",")}) VALUES (${keys.map(() => "?").join(",")})`,
    keys.map((k) => r[k] as never),
  );
}

/** 自分の作品と、退会して手放した作品 */
const OWN = `user_id IN (?, 'departed', '${GUEST}')`;
const mine = (t: string) => (t === "cheers" || t === "notices" ? `user_id = ?` : t === "works" ? OWN : `work_id IN (SELECT id FROM works WHERE ${OWN})`);
const dump = (d: Database) => Object.fromEntries(TABLES.map((t) => [t, rows(d, `SELECT 1 FROM sqlite_master WHERE name = ?`, t).length ? rows(d, `SELECT * FROM ${t} WHERE ${mine(t)}`, ME).map((r) => (r.user_id === GUEST ? { ...r, user_id: ME } : r)) : []])) as Pick<Saved, (typeof TABLES)[number]>;

export function snapshot(): Saved {
  return { v: 2, savedAt: Date.now(), signedIn, profile: rows(db, `SELECT * FROM profiles WHERE user_id = ?`, ME)[0] ?? null, ...dump(db) };
}

/** 保存してあった文字列を読む。日記だったころのものは、本番と同じ移行の SQL で作品に直す */
export function parseSaved(json: string): Saved {
  const s = JSON.parse(json) as Saved | SavedV1;
  if (s.v === 2) return s;
  const old = new SQL.Database();
  try {
    old.exec(schema);
    old.exec(tombstones);
    if (s.profile) insert(old, "profiles", s.profile);
    s.books.forEach((r) => insert(old, "books", r));
    s.entries.forEach((r) => insert(old, "entries", r));
    s.drafts.forEach((r) => insert(old, "entry_drafts", r));
    old.exec(worksMigration);
    return { v: 2, savedAt: s.savedAt, signedIn: s.signedIn, profile: s.profile, ...dump(old) };
  } finally {
    old.close();
  }
}

/** 数の控えは、parts を入れるときに数え直されるので、保存してあったものは使わない */
const COUNTS = ["written", "chars", "released", "released_chars", "released_last", "released_new"];
const uncounted = (r: Row) => Object.fromEntries(Object.entries(r).filter(([k]) => !COUNTS.includes(k)));

/** 自分のデータを置き換える（別の保存場所のほうが新しかったとき） */
export function restore(s: Saved) {
  db.exec("BEGIN");
  try {
    // works は最後に消す（ほかの表の「自分の分」を works から決めているため）
    for (const t of [...TABLES].reverse()) db.run(`DELETE FROM ${t} WHERE ${mine(t)}`, [ME]);
    if (s.profile) insert(db, "profiles", s.profile);
    for (const t of TABLES) (s[t] ?? []).forEach((r) => insert(db, t, t === "works" ? uncounted(r) : r));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function loadLocal(): Saved | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LS_KEY) ?? localStorage.getItem(OLD_KEY);
    return raw ? parseSaved(raw) : null;
  } catch (e) {
    console.warn("saved", e);
    try {
      if (raw) localStorage.setItem("365notes-demo:unreadable", raw); // 読めなかったものも捨てない
    } catch {
      /* 無視 */
    }
    return null;
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  // 全体を書き出すので、続けて打っているあいだは避ける（打った文は、頁ごとの退避が先に端末に残している）
  saveTimer = setTimeout(flush, 900);
}
export function flush() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const s = snapshot();
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch {
    /* 端末に残せなくても続ける */
  }
  try {
    const kept = rows(db, `SELECT work_id, day, revision, content, char_count, saved_at FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY work_id, day ORDER BY revision DESC) AS n FROM part_versions) WHERE n <= 10`);
    localStorage.setItem(VERSIONS_KEY, JSON.stringify(kept));
  } catch {
    /* 同上 */
  }
  listeners.forEach((f) => f(s));
}

// 閉じる・ほかのアプリへ移るときは、待っている書き出しをすぐ済ませる
const flushPending = () => saveTimer !== undefined && flush();
window.addEventListener("pagehide", flushPending);
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushPending());

/** はじめからやり直す（自分の作品をすべて消す） */
export function resetAll() {
  try {
    localStorage.removeItem(LS_KEY);
    localStorage.removeItem(VERSIONS_KEY);
    db.run("DELETE FROM part_versions");
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith("365notes:")) localStorage.removeItem(k);
    }
  } catch {
    /* 無視 */
  }
  restore({ v: 2, savedAt: Date.now(), signedIn: true, profile: null, works: [], parts: [], part_tombstones: [], cheers: [] });
  seedMe();
  signedIn = true;
  viewer = ME;
  clearGuest();
  flush();
}

function seedMe() {
  const now = new Date().toISOString();
  insert(db, "user", { id: ME, name: "あなた", email: "you@example.invalid", emailVerified: 0, createdAt: now, updatedAt: now });
  insert(db, "profiles", {
    user_id: ME,
    handle: "anata",
    display_name: "あなた",
    bio: "",
    timezone: "Asia/Tokyo",
    default_direction: "vertical",
    created_at: now,
    updated_at: now,
  });
  addKey(ME);
  insert(db, "recovery_codes", { code_hash: "demo", user_id: ME, created_at: now, confirmed_at: now });
}

/** Asia/Tokyo での今日から n 日前 */
const daysAgo = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date(Date.now() - n * 86400000));

function seedOthers() {
  const now = new Date().toISOString();
  for (const p of PEOPLE) {
    insert(db, "user", { id: p.id, name: p.name, email: `${p.handle}@example.invalid`, emailVerified: 0, createdAt: now, updatedAt: now });
    insert(db, "profiles", {
      user_id: p.id,
      handle: p.handle,
      display_name: p.name,
      bio: p.bio,
      timezone: "Asia/Tokyo",
      default_direction: "vertical",
      created_at: now,
      updated_at: now,
    });
    p.works.forEach((w, i) => {
      const id = `${p.id}-${i + 1}`;
      insert(db, "works", {
        id,
        user_id: p.id,
        title: w.title,
        synopsis: w.synopsis,
        start_date: daysAgo(w.started),
        days: 365,
        dated: w.untied ? 0 : 1,
        finished_at: w.finished ? now : null,
        writing_direction: w.dir,
        visibility: w.vis,
        heading: w.heading ?? "day",
        created_at: now,
        updated_at: now,
      });
      for (const e of w.parts) {
        const at = new Date(Date.now() - (w.started - e.day + 1) * 86400000).toISOString();
        const n = Array.from(e.text).length;
        const out = !e.held;
        insert(db, "parts", {
          work_id: id,
          day: e.day,
          content: e.text,
          char_count: n,
          revision: 1,
          released_content: out ? e.text : null,
          released_chars: out ? n : null,
          released_at: out ? at : null,
          created_at: at,
          updated_at: at,
        });
      }
      for (const c of w.cheers) insert(db, "cheers", { work_id: id, user_id: c, created_at: now });
    });
  }
}

export async function boot() {
  SQL = await initSqlJs({ wasmBinary: wasm as unknown as ArrayBuffer });
  db = new SQL.Database();
  db.exec(schema);
  db.exec(tombstones);
  db.exec(worksMigration);
  db.exec(typesetting);
  db.exec(partVersions);
  db.exec(reports);
  db.exec(departed);
  db.exec(notices);
  db.exec(untied);
  db.exec(passkeys);
  db.exec(writingDays);
  db.exec(covers);
  seedOthers();
  seedMe();
  const local = loadLocal();
  if (local) restore(local);
  try {
    (JSON.parse(localStorage.getItem(VERSIONS_KEY) ?? "[]") as Row[]).forEach((r) => insert(db, "part_versions", r));
  } catch {
    /* なくても続ける */
  }
  // 書いた日の記録ができる前の保存や見本には、本番の移行と同じ割り出しを使う
  if (!rows(db, `SELECT 1 FROM writing_days LIMIT 1`).length) db.exec(writingDays.slice(writingDays.indexOf("INSERT INTO")));
}

const env = () => ({ DB: d1(db, scheduleSave), APP_ORIGIN: location.origin, BETTER_AUTH_SECRET: "", ADMIN_USER_IDS: ME }) as unknown as AppEnv["Bindings"];

const app = new Hono<AppEnv>({ strict: false }).basePath("/api");
app.use("*", async (c, next) => {
  c.set("viewer", signedIn ? { userId: viewer, since: Date.now() } : null);
  await next();
});
// お試し版では「あなた」が管理者も兼ねる（通報から管理までを試せるように）
const clearGuest = () => {
  for (const t of ["writing_days", "part_versions", "part_tombstones", "parts"]) db.run(`DELETE FROM ${t} WHERE work_id IN (SELECT id FROM works WHERE user_id = ?)`, [GUEST]);
  for (const t of ["works", "cheers", "notices", "profiles", "recovery_codes"]) db.run(`DELETE FROM ${t} WHERE user_id = ?`, [GUEST]);
  db.run(`DELETE FROM passkey WHERE "userId" = ?`, [GUEST]);
  db.run(`DELETE FROM "user" WHERE id = ?`, [GUEST]);
};
const addKey = (userId: string) => {
  const id = crypto.randomUUID();
  const now = new Date();
  insert(db, "passkey", { id, name: new Intl.DateTimeFormat("ja-JP", { dateStyle: "long" }).format(now), publicKey: "", userId, credentialID: id, counter: 0, deviceType: "multiDevice", backedUp: 1, createdAt: now.toISOString() });
};
// 仮のログイン：鍵も復旧コードも確かめず、「あなた」として入る。登録せずに書いていた本は、いっしょに移す
const signIn = () => {
  if (viewer === GUEST || rows(db, `SELECT 1 FROM "user" WHERE id = ?`, GUEST).length) {
    db.run(`UPDATE works SET user_id = ? WHERE user_id = ? AND written > 0`, [ME, GUEST]);
    clearGuest();
  }
  viewer = ME;
  if (!rows(db, `SELECT id FROM "user" WHERE id = ?`, ME).length) seedMe(); // 退会したあと：はじめから
  signedIn = true;
  flush();
};
// もう入っている人が鍵を使うのは、確かめ直すとき。登録せずに書いている人なら、「あなた」の本をひらくとき
app.post("/auth/demo/open", async (c) => {
  if (!signedIn || !(await isRegistered(c.env.DB, viewer))) signIn();
  return c.json({ ok: true });
});
app.post("/auth/recovery/sign-in", (c) => (signIn(), c.json({ ok: true })));
app.post("/auth/guest", async (c) => {
  if (!signedIn) {
    signIn(); // 前に試したぶんは「あなた」の本へまとめておく
    const now = new Date().toISOString();
    insert(db, "user", { id: GUEST, name: "ゲスト", email: "guest@example.invalid", emailVerified: 0, createdAt: now, updatedAt: now });
    await guestProfile(c.env.DB, GUEST, "Asia/Tokyo", now).run();
    viewer = GUEST;
    flush();
  }
  return c.json({ ok: true });
});
app.post("/auth/demo/create-key", (c) => (addKey(viewer), c.json({ ok: true })));
app.get("/auth/passkey/list-user-passkeys", (c) => c.json(rows(db, `SELECT id, name, "createdAt" FROM passkey WHERE "userId" = ? ORDER BY "createdAt"`, viewer)));
app.post("/auth/passkey/delete-passkey", async (c) => (db.run(`DELETE FROM passkey WHERE id = ? AND "userId" = ?`, [(await c.req.json()).id, viewer]), c.json({ status: true }))); 
app.post("/auth/sign-out", (c) => ((signedIn = false), flush(), c.json({ ok: true })));
app.route("/me", meRoutes);
app.route("/admin", adminRoutes);
app.route("/", publicRoutes);
app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "internal_error" }, 500);
});

/** /api/* への fetch をこの中で受ける */
export function installFetch() {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
    if (!url.pathname.startsWith("/api/") && !(typeof input === "string" && input.startsWith("/api/"))) return real(input, init);
    const path = typeof input === "string" && input.startsWith("/api/") ? input : url.pathname + url.search;
    const { keepalive: _k, credentials: _c, cache: _x, ...rest } = init ?? {};
    const req = new Request(new URL(path, "http://demo.local"), rest);
    return app.fetch(req, env());
  };
}
