"use client";

/**
 * 圏外でも自分の本を開いて書けるようにするための控え（IndexedDB）。
 * - 控えるのは本人だけの応答（/api/me 以下）。ほかの人の作品は、公開をやめられたあとも読めてしまうので控えない
 * - 通信できないときだけ使う。ログアウト・ログイン切れ・別の人のログインで消す
 * - 書いた文の保存は draftStore（未送信の原稿）と版番号が受け持つ。ここは「最後に見たサーバの状態」だけを持つ
 */
const DB = "365notes-offline";
const STORE = "kv";
const USER = "365notes:last-user";

let on = false;
/** 本番の画面からだけ呼ぶ（お試し版は、サーバごとブラウザの中にあるので要らない） */
export const enableOffline = () => {
  on = typeof indexedDB !== "undefined";
};
export const offlineEnabled = () => on;

let opened: Promise<IDBDatabase> | null = null;
function open() {
  opened ??= new Promise<IDBDatabase>((ok, ng) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  }).catch((e) => {
    opened = null;
    throw e;
  });
  return opened;
}
/** 端末の記録が返事をしないことがある（iOS）。控えのために画面を止めないよう、待つのはここまで */
const WAIT_MS = 1500;
/** 返事がなかったら、しばらくは控えを使わない（一つずつ待って、画面が何秒も遅れるのを防ぐ） */
let pausedUntil = 0;
const run = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void, force = false): Promise<T | undefined> => {
  if (Date.now() < pausedUntil && !force) return Promise.reject(new Error("offline store is paused"));
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, ng) => {
    timer = setTimeout(() => {
      opened = null; // 次は開き直す
      pausedUntil = Date.now() + 60_000;
      ng(new Error("offline store timed out"));
    }, WAIT_MS);
  });
  return Promise.race([transact(mode, f), late]).finally(() => clearTimeout(timer));
};
async function transact<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const tx = (await open()).transaction(STORE, mode);
  const r = f(tx.objectStore(STORE));
  return new Promise((ok, ng) => {
    tx.oncomplete = () => ok(r ? r.result : undefined);
    tx.onerror = tx.onabort = () => ng(tx.error);
  });
}
const user = () => {
  try {
    return localStorage.getItem(USER) ?? "";
  } catch {
    return "";
  }
};
// /api/me は「誰か」を知るための応答なので、人の印をつけずに一つだけ置く
const key = (path: string) => (path === "/api/me" ? path : `${user()} ${path}`);
const put = (path: string, data: unknown) => run("readwrite", (s) => s.put(data, key(path))).catch(() => {});
const get = <T>(path: string) => run<T>("readonly", (s) => s.get(key(path)) as IDBRequest<T>).catch(() => undefined);

const PART = /^(\/api\/me\/works\/[^/?]+)\/parts\/(\d+)(\/release)?(?:\?.*)?$/;
const KEEP = /^\/api\/me(\/days|\/works(\/[^/]+(\/export|\/parts\/\d+|\/glimpses\/\d+)?)?)?$/;

export const canKeep = (path: string) => on && KEEP.test(path);

type Part = { day: number; revision: number; content: string };
type Page = { part: Part | null; prev: number | null; next: number | null };

/** 成功した応答を控える。書き込みの応答は、その頁の控えにも映す（古い版を前提に書き始めないように） */
export async function remember(method: string, path: string, data: unknown) {
  if (!on || (!user() && path !== "/api/me")) return;
  if (method === "GET") return void (KEEP.test(path) && (await put(path, data)));
  const m = PART.exec(path);
  if (!m) return;
  const page = `${m[1]}/parts/${m[2]}`;
  const old = await get<Page>(page);
  const part = (data as { part?: Part | null } | undefined)?.part ?? null;
  if (method === "PATCH" && !part) return;
  await put(page, { prev: old?.prev ?? null, next: old?.next ?? null, part });
}

/** 控えを探す。頁は、作品まるごとの控えからも探し、版の新しいほうを使う */
export async function recall<T>(path: string): Promise<T | undefined> {
  if (!on) return undefined;
  const kept = await get<T>(path);
  const m = PART.exec(path);
  if (!m) return kept;
  const page = kept as Page | undefined;
  const whole = await get<{ parts: Part[] }>(`${m[1]}/export`);
  if (!whole) return kept;
  const day = Number(m[2]);
  const days = whole.parts.filter((p) => p.content).map((p) => p.day);
  const near = { prev: days.filter((d) => d < day).pop() ?? null, next: days.find((d) => d > day) ?? null };
  const inWhole = whole.parts.find((p) => p.day === day) ?? null;
  // 頁ごとの控えが「白紙」なら、まるごとの控えより後に消したもの。版の比べようがないので頁ごとのほうを使う
  const part = page ? (page.part && inWhole && inWhole.revision > page.part.revision ? inWhole : page.part) : inWhole;
  return { ...near, part } as T;
}

/** 送ったばかりの本を控えに足す（すぐ圏外になっても開けるように） */
export async function keepNew(work: { id: string }) {
  if (!on) return;
  const path = `/api/me/works/${work.id}`;
  const list = await get<{ works: { id: string }[] }>("/api/me/works");
  await Promise.all([
    put(path, { work, parts: [], days: [] }),
    put(`${path}/export`, { work, parts: [] }),
    list && !list.works.some((w) => w.id === work.id) ? put("/api/me/works", { ...list, works: [work, ...list.works] }) : undefined,
  ]);
}
/** 作品まるごとの控えが、一覧で見えている姿と同じか */
export async function isWhole(work: { id: string }): Promise<boolean> {
  const whole = await get<{ work: unknown }>(`/api/me/works/${work.id}/export`);
  return !!whole && JSON.stringify(whole.work) === JSON.stringify(work);
}

/** 控えをすべて消す（ログアウトなど。休んでいるあいだでも必ず試みる） */
/** 消したことを、画面に出している写真にも伝える */
export const onForget = new Set<() => void>();
export const forgetAll = () => (onForget.forEach((f) => f()), typeof indexedDB === "undefined" ? Promise.resolve() : run("readwrite", (s) => void s.clear(), true).catch(() => {}));

/** 表紙に選んだ写真。この端末の中だけに置き、どこにも送らない。控えと同じ場所なので、ログアウトなどで一緒に消える */
export interface Photo {
  bytes: ArrayBuffer;
  label: boolean;
}
const photoKey = (id: string) => `${user()} cover:${id}`;
export const photos = {
  who: () => user(),
  all: async (): Promise<[string, Photo][]> => {
    if (typeof indexedDB === "undefined") return [];
    const from = photoKey("");
    const range = IDBKeyRange.bound(from, `${from}\uffff`);
    const [keys, values] = await Promise.all([run<IDBValidKey[]>("readonly", (s) => s.getAllKeys(range), true), run<Photo[]>("readonly", (s) => s.getAll(range), true)]);
    return (keys ?? []).map((k, i) => [String(k).slice(from.length), values![i]!]);
  },
  save: (id: string, p: Photo) => run("readwrite", (s) => void s.put(p, photoKey(id)), true),
  drop: (id: string) => run("readwrite", (s) => void s.delete(photoKey(id)), true),
};

/** 控えから返した応答かどうか */
const fromKept = new WeakSet<object>();
export const markKept = <T>(d: T): T => (d && typeof d === "object" && fromKept.add(d), d);
export const isKept = (d: unknown) => !!d && typeof d === "object" && fromKept.has(d);
