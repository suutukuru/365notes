/**
 * お試し版の「サーバー」。本番と同じ API のルート（apps/api/src/routes）を、
 * ブラウザの中の SQLite（sql.js）の上で動かす。
 * - ログインは仮のもの（いつでも「あなた」としてログインできる）
 * - 自分の頁・下書き・プロフィールだけを、この端末（と、使えればアーティファクトの保存場所）に残す
 */
import { Hono } from "hono";
import initSqlJs, { type Database } from "sql.js/dist/sql-wasm-browser.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm";
import schema from "../../api/migrations/0001_init.sql";
import tombstones from "../../api/migrations/0002_entry_tombstones.sql";
import type { AppEnv } from "../../api/src/env";
import { meRoutes } from "../../api/src/routes/me";
import { publicRoutes } from "../../api/src/routes/public";
import { d1 } from "./d1";
import { daysAgo, PEOPLE } from "./seed";

export const ME = "demo-me";
const LS_KEY = "365notes-demo:v1";

export type Saved = {
  v: 1;
  savedAt: number;
  signedIn: boolean;
  profile: Record<string, unknown> | null;
  books: Record<string, unknown>[];
  entries: Record<string, unknown>[];
  drafts: Record<string, unknown>[];
};

let db: Database;
let signedIn = true;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(s: Saved) => void>();

/** 保存が必要になったときに呼ばれる先（アーティファクトの保存場所への同期など） */
export const onSaved = (f: (s: Saved) => void) => listeners.add(f);

function rows(sql: string, ...args: (string | number)[]) {
  const st = db.prepare(sql);
  st.bind(args);
  const out: Record<string, unknown>[] = [];
  while (st.step()) out.push(st.getAsObject() as Record<string, unknown>);
  st.free();
  return out;
}

function insert(table: string, r: Record<string, unknown>) {
  const keys = Object.keys(r);
  db.run(
    `INSERT OR REPLACE INTO ${table} (${keys.map((k) => `"${k}"`).join(",")}) VALUES (${keys.map(() => "?").join(",")})`,
    keys.map((k) => r[k] as never),
  );
}

export function snapshot(): Saved {
  return {
    v: 1,
    savedAt: Date.now(),
    signedIn,
    profile: rows(`SELECT * FROM profiles WHERE user_id = ?`, ME)[0] ?? null,
    books: rows(`SELECT * FROM books WHERE user_id = ?`, ME),
    entries: rows(`SELECT * FROM entries WHERE user_id = ?`, ME),
    drafts: rows(`SELECT * FROM entry_drafts WHERE user_id = ?`, ME),
  };
}

/** 自分のデータを置き換える（別の保存場所のほうが新しかったとき） */
export function restore(s: Saved) {
  db.exec("BEGIN");
  try {
    for (const t of ["entry_drafts", "entries", "books"]) db.run(`DELETE FROM ${t} WHERE user_id = ?`, [ME]);
    if (s.profile) insert("profiles", s.profile);
    s.books.forEach((r) => insert("books", r));
    s.entries.forEach((r) => insert("entries", r));
    s.drafts.forEach((r) => insert("entry_drafts", r));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  signedIn = s.signedIn;
}

export function loadLocal(): Saved | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}
export function flush() {
  clearTimeout(saveTimer);
  const s = snapshot();
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch {
    /* 端末に残せなくても続ける */
  }
  listeners.forEach((f) => f(s));
}

/** はじめからやり直す（自分の頁をすべて消す） */
export function resetAll() {
  try {
    localStorage.removeItem(LS_KEY);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith("365notes:")) localStorage.removeItem(k);
    }
  } catch {
    /* 無視 */
  }
  restore({ v: 1, savedAt: Date.now(), signedIn: true, profile: null, books: [], entries: [], drafts: [] });
  seedMe();
  flush();
}

function seedMe() {
  const now = new Date().toISOString();
  insert("user", { id: ME, name: "あなた", email: "you@example.invalid", emailVerified: 0, createdAt: now, updatedAt: now });
  insert("profiles", {
    user_id: ME,
    handle: "anata",
    display_name: "あなた",
    bio: "",
    timezone: "Asia/Tokyo",
    default_direction: "horizontal",
    created_at: now,
    updated_at: now,
  });
}

function seedOthers() {
  const now = new Date().toISOString();
  let n = 0;
  for (const p of PEOPLE) {
    insert("user", { id: p.id, name: p.name, email: `${p.handle}@example.invalid`, emailVerified: 0, createdAt: now, updatedAt: now });
    insert("profiles", {
      user_id: p.id,
      handle: p.handle,
      display_name: p.name,
      bio: p.bio,
      timezone: "Asia/Tokyo",
      default_direction: "vertical",
      created_at: now,
      updated_at: now,
    });
    for (const e of p.entries) {
      const date = daysAgo(e.daysAgo);
      const year = Number(date.slice(0, 4));
      const bookId = `${p.id}-${year}`;
      insert("books", { id: bookId, user_id: p.id, year, title: null, created_at: now });
      insert("entries", {
        id: `${p.id}-${date}`,
        book_id: bookId,
        user_id: p.id,
        entry_date: date,
        content: e.text,
        char_count: Array.from(e.text).length,
        visibility: e.vis,
        writing_direction: e.dir,
        revision: 1,
        rand: (n++ * 0.618) % 1,
        created_at: now,
        recorded_date: date,
        recorded_tz: "Asia/Tokyo",
        updated_at: now,
        published_at: e.vis === "public" ? now : null,
      });
    }
  }
}

export async function boot() {
  const SQL = await initSqlJs({ wasmBinary: wasm as unknown as ArrayBuffer });
  db = new SQL.Database();
  db.exec(schema);
  db.exec(tombstones);
  seedOthers();
  seedMe();
  const local = loadLocal();
  if (local) restore(local);
}

const env = () => ({ DB: d1(db, scheduleSave), APP_ORIGIN: location.origin, BETTER_AUTH_SECRET: "" }) as unknown as AppEnv["Bindings"];

const app = new Hono<AppEnv>({ strict: false }).basePath("/api");
app.use("*", async (c, next) => {
  c.set("viewer", signedIn ? { userId: ME } : null);
  await next();
});
// 仮のログイン：どんなメールアドレスとパスワードでも「あなた」として入る
app.post("/auth/sign-in/email", (c) => ((signedIn = true), flush(), c.json({ ok: true })));
app.post("/auth/sign-up/email", (c) => ((signedIn = true), flush(), c.json({ ok: true })));
app.post("/auth/sign-out", (c) => ((signedIn = false), flush(), c.json({ ok: true })));
app.route("/me", meRoutes);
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
