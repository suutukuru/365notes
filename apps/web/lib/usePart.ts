"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, sendNewWorks, type Heading, type OwnPart } from "./api";
import { CONFIG } from "./config";
import type { Version } from "@/components/Versions";
import { clearLocal, clearLocalIf, dirtyPages, isOwnSave, loadLocal, saveLocal } from "./draftStore";
import { isKept, recall } from "./offline";

/**
 * 第N日の頁の保存。書いた文字はそのまま手元の文として残る。
 * 読者に見えるのは「出した」ときの写しだけなので、自動保存が読者に見えることはない。
 *
 * 保存は二層：
 *   1. 入力のたびに端末へ退避（localStorage）   … 通信できなくても、閉じても消えない
 *   2. 入力が止まったらサーバへ（PUT parts/N）   … 版番号（revision）が一致するときだけ
 * 頁を空にして書き終えたら白紙に戻す（出してある日は、空の文として残す）。
 *
 * 約束：
 * - 通信はすべて頁ごとに一本の列に並べて順に実行する。
 * - 端末どうしの競合は版番号で検出し、時刻では判断しない。中身が同じなら黙って版を取り込む。
 * - 外から textarea の値を書き換えるのは、読み込み・競合の解決のときだけ。
 */

/** 頁が開かないとき、端末にある文で先に開くまで。まだ送れていない文があれば、それがいちばん新しいので早めに */
const OPEN_MS = 3500;
const OPEN_MINE_MS = 700;

export type SaveStatus = "loading" | "clean" | "local" | "saving" | "saved" | "offline" | "conflict" | "error";

export interface Side {
  label: string;
  text: string;
}

export interface PartConflict {
  mine: Side;
  theirs: Side;
  part: OwnPart | null;
}

export const STATUS_LABEL: Record<SaveStatus, string> = {
  loading: "",
  clean: "",
  local: "端末に保存ずみ",
  saving: "保存しています",
  saved: "保存しました",
  offline: "端末に保存ずみ（圏外）",
  conflict: "別の端末で書かれています",
  error: "保存できませんでした",
};

type Neighbors = { prev: number | null; next: number | null };
type Loaded = Neighbors & { part: OwnPart | null };
type Mine = { text: string; baseRevision: number; sent?: string[] };

/**
 * 通信の列は頁ごとに一本（画面の部品ではなくモジュールに持つ）。
 * 頁をめくってすぐ戻ったとき、閉じた頁の保存が終わってから新しい頁が読み込むようにする。
 */
const queues = new Map<string, Promise<unknown>>();
/** いま開いている頁（送り直しは、開いている頁には手を出さない） */
const openPages = new Set<string>();

/** いま送っている保存があれば、済むまで待つ約束を返す。なければ null */
export const pendingSaves = () => (queues.size ? Promise.all(queues.values()) : null);
/** その頁の保存が、すべて済むまで待つ */
export const savesDone = (userId: string, workId: string, day: number) => queues.get(`${userId}:${workId}:${day}`) ?? Promise.resolve();

function enqueueOn<T>(qkey: string, op: () => Promise<T>): Promise<T | undefined> {
  const prev = queues.get(qkey) ?? Promise.resolve();
  const p = prev.then(op, op);
  const tail = p.catch(() => undefined);
  queues.set(qkey, tail);
  void tail.then(() => queues.get(qkey) === tail && queues.delete(qkey));
  return tail;
}

/**
 * 送れないまま閉じた頁を送り直す（アプリを開いたとき・オンラインに戻ったとき・ログアウトの前）。
 * 食い違いがあれば端末に残し、その頁を開いたときに選んでもらう。まだ残っている頁の数を返す
 */
export async function sendLeftovers(userId: string): Promise<number> {
  const works = await sendNewWorks();
  await Promise.all(
    dirtyPages(userId).map((page) =>
      enqueueOn(`${userId}:${page}`, async () => {
        const local = loadLocal(userId, page);
        if (openPages.has(`${userId}:${page}`) || !local?.dirty || !local.content.trim()) return;
        const [workId, day] = page.split(":");
        const send = (base_revision: number) => api("PUT", `/api/me/works/${workId}/parts/${day}`, { content: local.content, base_revision, written_at: local.savedAt });
        await send(local.baseRevision).catch(async (e) => {
          // 前に送ったとき、返事を受け取る前に頁を離れていた：同じ文が届いているなら、もう済んでいる
          const saved = e instanceof ApiError && e.status === 409 ? (e.body as { part: OwnPart | null }).part : null;
          if (saved && saved.content.trim() === local.content.replace(/\r\n?/g, "\n").trim()) return;
          // 届いていたのが、この文の書きかけ（自分が送ったもの）なら、その続きとして送る
          if (!saved || !isOwnSave(saved, local.sent)) throw e;
          await send(saved.revision);
        });
        clearLocalIf(userId, page, local.content);
      }),
    ),
  );
  return dirtyPages(userId).length + works;
}

/** めくる前に用意しておいた、その頁の中身 */
export type Seed = Neighbors & { text: string; part: OwnPart | null; baseRevision: number; sent: string[]; dirty: boolean };

/** seed があれば、読み込みを待たずにそれで開く。書きはじめてもよい（送るのは、読み込んで突き合わせてから） */
export function usePart({ userId, workId, day, seed }: { userId: string; workId: string; day: number; seed: Seed | null }) {
  const page = `${workId}:${day}`;
  const url = `/api/me/works/${workId}/parts/${day}`;
  const [text, setText] = useState(seed?.text ?? "");
  const [part, setPart] = useState<OwnPart | null>(seed?.part ?? null);
  const [status, setStatus] = useState<SaveStatus>(!seed ? "loading" : seed.dirty ? "local" : seed.part ? "saved" : "clean");
  const [conflict, setConflict] = useState<PartConflict | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [neighbors, setNeighbors] = useState<Neighbors>({ prev: seed?.prev ?? null, next: seed?.next ?? null });

  /** 外から文を入れかえた回数。書く画面は、これが進んだときだけ入力欄を書き換える */
  const [epoch, setEpoch] = useState(0);
  const adoptText = (t: string) => {
    setText(t);
    setEpoch((n) => n + 1);
  };

  /** 非同期処理から常に最新を読むための値 */
  const s = useRef({
    text: seed?.text ?? "",
    baseRevision: seed?.baseRevision ?? 0,
    dirty: seed?.dirty ?? false,
    blocked: true, // 突き合わせ前・競合中はサーバへ送らない
    part: (seed?.part ?? null) as OwnPart | null,
    loaded: false,
    // 送ったが、返事をまだ受け取っていない文。用意しておいた文は、直前の頁から送っている途中かもしれないので入れておく
    sent: (seed ? [...seed.sent, seed.text] : []) as string[],
    at: 0, // 最後に書いた時刻
    keep: false, // 次の保存で、いまサーバにある文を「前の文」に必ず残す
  });
  const qkey = `${userId}:${page}`;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enqueue = useCallback(
    <T,>(op: () => Promise<T>) => enqueueOn(qkey, op),
    [qkey],
  );
  /** 保存の予約（reconcile から呼ぶため、後で定義する scheduleSave を指す） */
  const scheduleRef = useRef<(ms?: number) => void>(() => {});
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelay = useRef(2000);
  const alive = useRef(true);

  // ------------------------------------------------------------ 端末への退避
  const persistLocalNow = useCallback(() => {
    if (localTimer.current) {
      clearTimeout(localTimer.current);
      localTimer.current = null;
    }
    const v = s.current;
    if (!v.dirty) return;
    const ok = saveLocal(userId, page, {
      content: v.text,
      baseRevision: v.baseRevision,
      dirty: true,
      savedAt: v.at || loadLocal(userId, page)?.savedAt || Date.now(),
      ...(v.sent.length ? { sent: v.sent } : {}),
    });
    // 端末に空きがない：黙っていると、圏外で閉じたときに文が消える
    if (!ok) setNotice("この端末に空きがなく、控えを残せません。閉じる前に、つながるところで保存してください");
  }, [userId, page]);

  const persistLocalSoon = useCallback(() => {
    if (localTimer.current) return;
    localTimer.current = setTimeout(persistLocalNow, 400);
  }, [persistLocalNow]);

  const setPartBoth = (p: OwnPart | null) => {
    s.current.part = p;
    setPart(p);
  };

  // ------------------------------------------------------------ 突き合わせ
  /** サーバの状態と、手元の未送信の原稿（mine）を一つにする。読み込み・409 のときに使う */
  const reconcile = useCallback(
    (server: OwnPart | null, mine: Mine | null) => {
      const v = s.current;
      setPartBoth(server);
      const rev = server?.revision ?? 0;

      const adopt = (t: string, dirty: boolean) => {
        Object.assign(v, { text: t, baseRevision: rev, dirty, blocked: false, sent: [] });
        adoptText(t);
        setConflict(null);
        if (dirty) {
          persistLocalNow();
          setStatus("local");
          scheduleRef.current(300);
        } else {
          clearLocal(userId, page);
          setStatus(server ? "saved" : "clean");
        }
      };

      // サーバは末尾の空白・改行を落として持つ。その違いだけなら、画面の文はそのままにする（書いている途中の空行を消さない）
      const same = (t: string) => (server ? server.content === t.trimEnd() : !t.trim());
      if (!mine) return adopt(same(v.text) ? v.text : (server?.content ?? ""), false);
      if (same(mine.text)) return adopt(mine.text, false);
      // 手元の原稿が、いまのサーバの版を前提に書かれている（未送信なだけ）。自分が送った文の続きも同じ
      if (mine.baseRevision === rev || isOwnSave(server, mine.sent)) return adopt(mine.text, true);
      Object.assign(v, { text: mine.text, baseRevision: mine.baseRevision, dirty: true, blocked: true });
      adoptText(mine.text);
      setConflict({
        mine: { label: "この端末で書いた文", text: mine.text },
        theirs: server ? { label: "別の端末で書かれた文", text: server.content } : { label: "別の端末で消された（白紙）", text: "" },
        part: server,
      });
      setStatus("conflict");
    },
    [userId, page, persistLocalNow],
  );

  // ------------------------------------------------------------ 読み込み
  /** 通信の失敗が一時的なこともあるので、間をあけて読み直す */
  const loadRef = useRef<() => void>(() => {});
  const reloadLater = () => {
    if (!alive.current) return;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => alive.current && loadRef.current(), retryDelay.current);
    retryDelay.current = Math.min(retryDelay.current * 2, 30000);
  };
  const load = useCallback(
    () =>
      enqueue(async () => {
        const v = s.current;
        let data: Loaded;
        try {
          data = await api<Loaded>("GET", url);
        } catch {
          // オフライン：端末の退避があれば書き続けられる。基準の版が分からないので送らない
          // （もう書きはじめていれば、画面の文のほうが新しいので触らない）
          if (!v.loaded && !v.dirty) {
            const local = loadLocal(userId, page);
            Object.assign(v, local ? { text: local.content, baseRevision: local.baseRevision, dirty: local.dirty, sent: local.sent ?? [] } : {});
            adoptText(v.text);
          }
          v.blocked = true;
          setStatus("offline");
          reloadLater();
          return;
        }
        const kept = isKept(data);
        if (!kept) retryDelay.current = 2000;
        setNeighbors({ prev: data.prev, next: data.next });
        let mine: Mine | null = null;
        if (v.dirty) mine = { text: v.text, baseRevision: v.baseRevision, sent: v.sent };
        else {
          const local = loadLocal(userId, page);
          if (local?.dirty) mine = { text: local.content, baseRevision: local.baseRevision, sent: local.sent };
        }
        v.loaded = true;
        reconcile(data.part, mine);
        // 圏外：控えから開いた。書いた文は控えの版を前提に端末へ残し、つながったら送る（食い違えば、そのとき選んでもらう）
        if (kept) {
          setStatus((st) => (st === "conflict" ? st : "offline"));
          if (!v.dirty) reloadLater();
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enqueue, page, userId, reconcile],
  );

  loadRef.current = () => void load();
  /**
   * 前の保存や読み込みの返事を待ったまま、頁が開かない：端末にある文で先に開いて、書けるようにする。
   * 送るのは、読み込みが済んで突き合わせてから（blocked のまま）
   */
  const openKept = async () => {
    const v = s.current;
    if (seed || v.loaded || !v.blocked) return;
    const local = loadLocal(userId, page);
    const kept = local?.dirty ? null : await recall<Loaded>(url);
    if (!alive.current || v.loaded || v.dirty || (!local?.dirty && !kept)) return;
    Object.assign(v, local?.dirty ? { text: local.content, baseRevision: local.baseRevision, dirty: true, sent: local.sent ?? [] } : { text: kept?.part?.content ?? "", baseRevision: kept?.part?.revision ?? 0 });
    adoptText(v.text);
    if (kept) setNeighbors({ prev: kept.prev, next: kept.next });
    setPartBoth(kept?.part ?? null);
    setStatus("offline");
  };

  useEffect(() => {
    alive.current = true;
    openPages.add(qkey);
    void load();
    const wait = setTimeout(() => void openKept(), loadLocal(userId, page)?.dirty ? OPEN_MINE_MS : OPEN_MS);
    return () => {
      clearTimeout(wait);
      alive.current = false;
      openPages.delete(qkey);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------ サーバへ保存
  const save = useCallback(
    /** final：完了・頁を離れるとき。頁を空にしたときに文を消すのはこのときだけ（全選択して消した直後に消えないように） */
    (opts: { keepalive?: boolean; final?: boolean } = {}) =>
      enqueue(async () => {
        const v = s.current;
        if (v.blocked || !v.dirty) return;
        const sent = v.text;
        const init = opts.keepalive ? { keepalive: true } : undefined;
        const emptying = !sent.trim();
        if (emptying && !opts.final) {
          setStatus("local");
          return;
        }
        setStatus("saving");
        try {
          if (emptying && !v.part?.released) {
            // 頁を空にした：その版の文を消して白紙に戻す
            if (v.baseRevision > 0) await api("DELETE", `${url}?revision=${v.baseRevision}`, undefined, init);
            v.baseRevision = 0;
            setPartBoth(null);
          } else {
            // 返事が途切れても、届いていたのが自分の文だと分かるように、送る前に控える
            v.sent = [...v.sent.filter((t) => t !== sent), sent].slice(-3);
            persistLocalNow();
            const r = await api<{ part: OwnPart }>("PUT", url, { content: emptying ? "" : sent, base_revision: v.baseRevision, written_at: v.at || loadLocal(userId, page)?.savedAt, ...(v.keep ? { keep: true } : {}) }, init);
            v.baseRevision = r.part.revision;
            setPartBoth(r.part);
          }
          retryDelay.current = 2000;
          v.sent = [];
          v.keep = false;
          if (v.text === sent) {
            v.dirty = false;
            // 同じ日を別に開き直していれば、そちらの退避を消さない
            clearLocalIf(userId, page, sent);
            setStatus(v.part ? "saved" : "clean");
          } else {
            setStatus("local");
            persistLocalNow();
          }
        } catch (e) {
          const server = e instanceof ApiError && e.status === 409 ? (e.body as { part: OwnPart | null }).part : undefined;
          if (server && isOwnSave(server, v.sent)) {
            // 前の保存は届いていて、返事だけが途切れていた。入力には触れず、版だけ合わせて続きを送る
            v.baseRevision = server.revision;
            v.sent = [];
            setPartBoth(server);
            persistLocalNow();
            scheduleRef.current(0);
          } else if (server !== undefined) {
            reconcile(server, { text: v.text, baseRevision: v.baseRevision });
          } else if (e instanceof ApiError && e.status === 400) {
            setStatus("error");
            setNotice(e.code === "too_long" ? `${CONFIG.maxEntryChars.toLocaleString()}字までです` : "保存できない内容です");
          } else {
            setStatus("offline");
            // 一時的な失敗なら、間をあけて送り直す（頁を離れたあとは sendLeftovers が引き受ける）
            if (alive.current) {
              if (retryTimer.current) clearTimeout(retryTimer.current);
              retryTimer.current = setTimeout(() => alive.current && void save(opts.final ? { final: true } : {}), retryDelay.current);
              retryDelay.current = Math.min(retryDelay.current * 2, 30000);
            }
          }
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enqueue, page, userId, reconcile, persistLocalNow],
  );

  const scheduleSave = useCallback(
    (ms: number = CONFIG.draftDebounceMs) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        void save();
      }, ms);
    },
    [save],
  );
  scheduleRef.current = scheduleSave;

  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 控えてある文を画面に出す */
  const showNow = useCallback(() => {
    if (!showTimer.current) return;
    clearTimeout(showTimer.current);
    showTimer.current = null;
    const v = s.current;
    setText(v.text);
    setNotice(null);
    if (v.dirty && !v.blocked) setStatus("local");
  }, []);

  /** すぐに保存する（頁をめくる・閉じるとき） */
  const flush = useCallback(
    (keepalive = false) => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      showNow();
      persistLocalNow();
      if (s.current.dirty && !s.current.blocked) void save({ keepalive, final: true });
    },
    [persistLocalNow, save, showNow],
  );

  // 画面に戻った・オンラインに戻った：未送信なら送り、そうでなければ最新を読み直す。離れるときは送る
  const conflictOpen = useRef(false);
  conflictOpen.current = conflict !== null;
  useEffect(() => {
    const resume = () => {
      if (conflictOpen.current) return;
      const v = s.current;
      if (v.blocked || !v.dirty) void load();
      else void save();
    };
    const onVis = () => (document.visibilityState === "visible" ? resume() : flush(true));
    const onHide = () => flush(true);
    window.addEventListener("online", resume);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("online", resume);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
      flush(true);
    };
  }, [load, save, flush]);

  // ------------------------------------------------------------ 操作
  /**
   * 打つたびに呼ばれる。変換中の表示を遅らせないよう、ここでは控えを取るだけにして、
   * 画面（字数・保存の状態）は手が少し止まってから一度に直す
   */
  const onInput = useCallback(
    (value: string, keep = false) => {
      const v = s.current;
      if (keep) v.keep = true;
      v.text = value;
      v.dirty = true;
      v.at = Date.now();
      persistLocalSoon();
      if (!v.blocked) scheduleSave();
      if (showTimer.current) clearTimeout(showTimer.current);
      showTimer.current = setTimeout(showNow, 350);
    },
    [persistLocalSoon, scheduleSave, showNow],
  );
  const currentText = useCallback(() => s.current.text, []);

  /** 前の文の一覧。いまの文を送り終えてから取る（圏外なら undefined） */
  const listVersions = useCallback(() => {
    flush();
    return enqueue(async () => (await api<{ versions: Version[] }>("GET", `${url}/versions`)).versions);
  }, [enqueue, flush, url]);
  const readVersion = useCallback((revision: number) => enqueue(async () => (await api<{ version: { content: string } }>("GET", `${url}/versions/${revision}`)).version.content), [enqueue, url]);

  /**
   * 出す（release）・ひっこめる（withdraw）。
   * 出すのは、いま画面にある文がサーバに保存されたことを確かめてから。成功したら true
   */
  const setReleased = useCallback(
    async (released: boolean): Promise<boolean> => {
      flush();
      const ok = await enqueue(async () => {
        const v = s.current;
        if (released && (v.blocked || v.dirty || !v.part)) {
          setNotice("保存できてから、もう一度お試しください");
          return false;
        }
        try {
          const r = released
            ? await api<{ part: OwnPart }>("POST", `${url}/release`, { revision: v.baseRevision })
            : await api<{ part: OwnPart | null }>("DELETE", `${url}/release`);
          const mine = v.dirty ? { text: v.text, baseRevision: v.baseRevision } : null;
          if (r.part?.revision === v.baseRevision) setPartBoth(r.part);
          else if (!r.part && v.part?.content === "") {
            // 空にしてあった日をひっこめた：白紙に戻る。押したあとに書いた分は、新しい頁として続ける
            reconcile(null, mine && { ...mine, baseRevision: 0 });
          }
          // 別の端末で書き直されていた：版だけ進めると次の保存で上書きしてしまうので、突き合わせる
          else reconcile(r.part, mine);
          setNotice(null);
          return true;
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            // 別の端末で書き直されていた：最新の文を見せて、出すかどうかを選び直してもらう
            reconcile((e.body as { part: OwnPart | null }).part, v.dirty ? { text: v.text, baseRevision: v.baseRevision } : null);
            setNotice("別の端末で書き直されていました。確かめてから、もう一度公開してください");
          } else setNotice(released ? "公開できませんでした" : "公開をやめられませんでした");
          return false;
        }
      });
      return ok === true;
    },
    [enqueue, flush, url, reconcile],
  );

  /** この頁の頭に刷るもの。文と版はそのまま */
  const setHeading = useCallback(
    (heading: Heading | null) =>
      enqueue(async () => {
        try {
          const r = await api<{ part: OwnPart }>("PATCH", url, { heading });
          const p = s.current.part;
          if (p) setPartBoth({ ...p, heading: r.part.heading });
        } catch {
          setNotice("ページの頭を変えられませんでした");
        }
      }),
    [enqueue, url],
  );

  /** 競合の解決：mine = この端末の文を残す（サーバの最新版の上に送り直す） */
  const resolve = useCallback(
    (keep: "mine" | "theirs") => {
      const c = conflictOpen.current ? conflict : null;
      if (!c) return;
      const v = s.current;
      const rev = c.part?.revision ?? 0;
      const pick = keep === "mine" ? c.mine : c.theirs;
      Object.assign(v, { text: pick.text, baseRevision: rev, blocked: false, dirty: keep === "mine", sent: [] });
      adoptText(pick.text);
      setConflict(null);
      if (keep === "mine") {
        persistLocalNow();
        setStatus("local");
        scheduleSave(0);
      } else {
        clearLocal(userId, page);
        setStatus(c.part ? "saved" : "clean");
      }
    },
    [conflict, persistLocalNow, scheduleSave, userId, page],
  );

  return {
    text,
    part,
    status,
    notice,
    conflict,
    neighbors,
    epoch,
    currentText,
    loaded: status !== "loading",
    onInput,
    listVersions,
    readVersion,
    setReleased,
    setHeading,
    resolve,
    flush,
  };
}
