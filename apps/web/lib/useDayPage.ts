"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type OwnDraft, type OwnEntry } from "./api";
import { CONFIG, type Direction, type Visibility } from "./config";
import { clearLocal, clearLocalIf, loadLocal, saveLocal } from "./draftStore";

/**
 * 一日の頁の保存（「綴じる」はない。書いた文字はそのまま本に残る）。
 *
 * 保存は二層：
 *   1. 入力のたびに端末へ退避（localStorage）   … 通信できなくても、閉じても消えない
 *   2. 入力が止まったら本文へ（PUT /entries）    … 版番号（revision）が一致するときだけ
 * 頁を空にしたら、その版の本文を消す（DELETE ?revision=）。
 *
 * 約束（以前の執筆画面から引き継ぐ）：
 * - 通信はすべて一本の列に並べて順に実行する。
 * - 端末どうしの競合は版番号で検出し、時刻では判断しない。中身が同じなら黙って版を取り込む。
 * - 外から textarea の値を書き換えるのは、読み込み・競合の解決のときだけ。
 * - 以前の「下書き」が残っていれば、それを続きとして取り込み、保存したときに消す。
 */

export type SaveStatus = "loading" | "clean" | "local" | "saving" | "saved" | "offline" | "conflict" | "error";

export interface Side {
  label: string;
  text: string;
  direction: Direction;
}

export interface DayConflict {
  mine: Side;
  theirs: Side;
  entry: OwnEntry | null;
}

export const STATUS_LABEL: Record<SaveStatus, string> = {
  loading: "",
  clean: "",
  local: "この端末に保存",
  saving: "保存しています",
  saved: "保存しました",
  offline: "この端末に保存（オフライン）",
  conflict: "別の端末で書かれています",
  error: "保存できませんでした",
};

type Loaded = { entry: OwnEntry | null; draft: OwnDraft | null; prev: string | null; next: string | null };

/**
 * 通信の列は日ごとに一本（画面の部品ではなくモジュールに持つ）。
 * 頁をめくってすぐ戻ったとき、閉じた頁の保存が終わってから新しい頁が読み込むようにする。
 */
const queues = new Map<string, Promise<unknown>>();

export function useDayPage({ userId, date, defaultDirection }: { userId: string; date: string; defaultDirection: Direction }) {
  const [text, setText] = useState("");
  const [direction, setDirectionState] = useState<Direction>(defaultDirection);
  const [entry, setEntry] = useState<OwnEntry | null>(null);
  const [pendingVisibility, setPendingVisibility] = useState<Visibility>("private");
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [conflict, setConflict] = useState<DayConflict | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [neighbors, setNeighbors] = useState<{ prev: string | null; next: string | null }>({ prev: null, next: null });

  /** 非同期処理から常に最新を読むための値 */
  const s = useRef({
    text: "",
    direction: defaultDirection as Direction,
    baseRevision: 0,
    /** 取り込んだ以前の下書きの版（保存に成功したら消える） */
    draftRevision: 0,
    dirty: false,
    blocked: true, // 突き合わせ前・競合中はサーバへ送らない
    entry: null as OwnEntry | null,
    pendingVisibility: "private" as Visibility,
    loaded: false,
  });
  const qkey = `${userId}:${date}`;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enqueue = useCallback(
    <T,>(op: () => Promise<T>): Promise<T | undefined> => {
      const prev = queues.get(qkey) ?? Promise.resolve();
      const p = prev.then(op, op);
      const tail = p.catch(() => undefined);
      queues.set(qkey, tail);
      void tail.then(() => queues.get(qkey) === tail && queues.delete(qkey));
      return p.catch(() => undefined);
    },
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
    saveLocal(userId, date, {
      content: v.text,
      direction: v.direction,
      baseRevision: v.baseRevision,
      baseDraftRevision: v.draftRevision,
      dirty: true,
      savedAt: Date.now(),
    });
  }, [userId, date]);

  const persistLocalSoon = useCallback(() => {
    if (localTimer.current) return;
    localTimer.current = setTimeout(persistLocalNow, 150);
  }, [persistLocalNow]);

  const setEntryBoth = (e: OwnEntry | null) => {
    s.current.entry = e;
    setEntry(e);
  };

  // ------------------------------------------------------------ 突き合わせ
  /** サーバの状態と、手元の未送信の原稿（mine）を一つにする。読み込み・409 のときに使う */
  const reconcile = useCallback(
    (serverEntry: OwnEntry | null, serverDraft: OwnDraft | null, mine: { text: string; direction: Direction; baseRevision: number } | null) => {
      const v = s.current;
      setEntryBoth(serverEntry);
      // 公開設定はサーバの状態を正とする（読み込み・競合のとき）
      v.pendingVisibility = serverEntry?.visibility ?? "private";
      setPendingVisibility(v.pendingVisibility);
      const rev = serverEntry?.revision ?? 0;
      // 以前の下書き：いまの本文を前提にしたものだけを続きとして取り込む
      const draftFits = serverDraft && serverDraft.base_revision === rev && serverDraft.content !== (serverEntry?.content ?? "");
      v.draftRevision = serverDraft?.draft_revision ?? 0;

      const adopt = (t: string, d: Direction, dirty: boolean) => {
        Object.assign(v, { text: t, direction: d, baseRevision: rev, dirty, blocked: false });
        setText(t);
        setDirectionState(d);
        setConflict(null);
        if (dirty) {
          persistLocalNow();
          setStatus("local");
          scheduleRef.current(300);
        } else {
          clearLocal(userId, date);
          setStatus(serverEntry ? "saved" : "clean");
        }
      };

      const server = serverEntry ? { text: serverEntry.content, direction: serverEntry.writing_direction } : null;

      if (mine) {
        if (server && server.text === mine.text && server.direction === mine.direction) return adopt(mine.text, mine.direction, false);
        if (!server && !mine.text.trim()) return adopt("", mine.direction, false);
        // 手元の原稿が、いまのサーバの版を前提に書かれている（未送信なだけ）
        if (mine.baseRevision === rev) return adopt(mine.text, mine.direction, true);
        v.blocked = true;
        setText(mine.text);
        setDirectionState(mine.direction);
        setConflict({
          mine: { label: "この端末で書いた文", text: mine.text, direction: mine.direction },
          theirs: server
            ? { label: "別の端末で書かれた文", text: server.text, direction: server.direction }
            : { label: "別の端末で消された（白紙）", text: "", direction: mine.direction },
          entry: serverEntry,
        });
        setStatus("conflict");
        return;
      }
      if (draftFits) return adopt(serverDraft!.content, serverDraft!.writing_direction, true);
      if (server) return adopt(server.text, server.direction, false);
      adopt("", defaultDirection, false);
    },
    [userId, date, defaultDirection, persistLocalNow],
  );

  // ------------------------------------------------------------ 読み込み
  const load = useCallback(
    () =>
      enqueue(async () => {
        const v = s.current;
        let data: Loaded;
        try {
          data = await api<Loaded>("GET", `/api/me/entries/${date}`);
        } catch {
          // オフライン：端末の退避があれば書き続けられる。基準の版が分からないので送らない
          if (!v.loaded) {
            const local = loadLocal(userId, date);
            Object.assign(v, local ? { text: local.content, direction: local.direction, baseRevision: local.baseRevision, dirty: local.dirty } : {});
            setText(v.text);
            setDirectionState(v.direction);
          }
          v.blocked = true;
          setStatus("offline");
          // 通信の失敗が一時的なこともあるので、間をあけて読み直す
          if (alive.current) {
            if (retryTimer.current) clearTimeout(retryTimer.current);
            retryTimer.current = setTimeout(() => alive.current && void load(), retryDelay.current);
            retryDelay.current = Math.min(retryDelay.current * 2, 30000);
          }
          return;
        }
        retryDelay.current = 2000;
        setNeighbors({ prev: data.prev, next: data.next });
        let mine: { text: string; direction: Direction; baseRevision: number } | null = null;
        if (v.dirty) mine = { text: v.text, direction: v.direction, baseRevision: v.baseRevision };
        else {
          const local = loadLocal(userId, date);
          if (local?.dirty) mine = { text: local.content, direction: local.direction, baseRevision: local.baseRevision };
        }
        v.loaded = true;
        reconcile(data.entry, data.draft, mine);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enqueue, date, userId, reconcile],
  );

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------ 本文へ保存
  const save = useCallback(
    /** final：完了・頁を離れるとき。頁を空にしたときに本文を消すのはこのときだけ（全選択して消した直後に消えないように） */
    (opts: { keepalive?: boolean; final?: boolean } = {}) =>
      enqueue(async () => {
        const v = s.current;
        if (v.blocked || !v.dirty) return;
        const sent = { text: v.text, direction: v.direction };
        const init = opts.keepalive ? { keepalive: true } : undefined;
        const emptying = !sent.text.trim();
        if (emptying && !opts.final) {
          setStatus("local");
          return;
        }
        setStatus("saving");
        try {
          if (emptying) {
            // 頁を空にした：その版の本文を消す（白紙の頁に戻る）。以前の下書きだけが残っていればそれも消す
            if (v.baseRevision > 0) await api("DELETE", `/api/me/entries/${date}?revision=${v.baseRevision}`, undefined, init);
            else if (v.draftRevision > 0) await api("DELETE", `/api/me/drafts/${date}`, undefined, init);
            v.baseRevision = 0;
            v.draftRevision = 0;
            v.pendingVisibility = "private";
            setPendingVisibility("private");
            setEntryBoth(null);
          } else {
            const isNew = v.baseRevision === 0;
            const r = await api<{ entry: OwnEntry }>(
              "PUT",
              `/api/me/entries/${date}`,
              {
                content: sent.text,
                writing_direction: sent.direction,
                base_revision: v.baseRevision,
                ...(v.draftRevision ? { base_draft_revision: v.draftRevision } : {}),
                ...(isNew ? { visibility: v.pendingVisibility } : {}),
              },
              init,
            );
            v.baseRevision = r.entry.revision;
            v.draftRevision = 0;
            setEntryBoth(r.entry);
          }
          if (v.text === sent.text && v.direction === sent.direction) {
            v.dirty = false;
            // 同じ日を別に開き直していれば、そちらの退避を消さない
            clearLocalIf(userId, date, sent.text);
            setStatus(v.entry ? "saved" : "clean");
          } else {
            setStatus("local");
            persistLocalNow();
          }
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            const { entry, draft } = e.body as { entry: OwnEntry | null; draft: OwnDraft | null };
            reconcile(entry, draft, { text: v.text, direction: v.direction, baseRevision: v.baseRevision });
          } else if (e instanceof ApiError && e.status === 400) {
            setStatus("error");
            setNotice(e.code === "too_long" ? `${CONFIG.maxEntryChars.toLocaleString()}字までです` : "保存できない内容です");
          } else {
            setStatus("offline");
          }
        }
      }),
    [enqueue, date, userId, reconcile, persistLocalNow],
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

  /** すぐに保存する（頁をめくる・閉じるとき） */
  const flush = useCallback(
    (keepalive = false) => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      persistLocalNow();
      if (s.current.dirty && !s.current.blocked) void save({ keepalive, final: true });
    },
    [persistLocalNow, save],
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
  const onInput = useCallback(
    (value: string) => {
      setText(value);
      setNotice(null);
      const v = s.current;
      v.text = value;
      v.dirty = true;
      persistLocalSoon();
      if (!v.blocked) {
        setStatus("local");
        scheduleSave();
      }
    },
    [persistLocalSoon, scheduleSave],
  );

  const setDirection = useCallback(
    (d: Direction) => {
      const v = s.current;
      if (d === v.direction) return;
      v.direction = d;
      setDirectionState(d);
      if (!v.text.trim() && !v.entry) return; // 白紙の頁は向きだけ変える（保存するものがない）
      v.dirty = true;
      persistLocalNow();
      if (!v.blocked) {
        setStatus("local");
        scheduleSave(300);
      }
    },
    [persistLocalNow, scheduleSave],
  );

  /** 公開・非公開。本文があれば PATCH、まだなければ最初の保存のときに付ける */
  const setVisibility = useCallback(
    (vis: Visibility) => {
      const v = s.current;
      v.pendingVisibility = vis;
      setPendingVisibility(vis);
      // 作成の保存が送信中でも、列の中で（その結果を見てから）決める
      void enqueue(async () => {
        if (!v.entry || v.entry.visibility === v.pendingVisibility) return;
        vis = v.pendingVisibility;
        try {
          const r = await api<{ entry: OwnEntry }>("PATCH", `/api/me/entries/${date}/visibility`, { visibility: vis });
          setEntryBoth(r.entry);
        } catch {
          setNotice("公開の設定を変えられませんでした");
          if (v.entry) {
            v.pendingVisibility = v.entry.visibility;
            setPendingVisibility(v.entry.visibility);
          }
        }
      });
    },
    [enqueue, date],
  );

  /** 競合の解決：mine = この端末の文を残す（サーバの最新版の上に送り直す） */
  const resolve = useCallback(
    (keep: "mine" | "theirs") => {
      const c = conflictOpen.current ? conflict : null;
      if (!c) return;
      const v = s.current;
      const rev = c.entry?.revision ?? 0;
      const pick = keep === "mine" ? c.mine : c.theirs;
      Object.assign(v, { text: pick.text, direction: pick.direction, baseRevision: rev, blocked: false, dirty: keep === "mine" });
      setText(pick.text);
      setDirectionState(pick.direction);
      setConflict(null);
      if (keep === "mine") {
        persistLocalNow();
        setStatus("local");
        scheduleSave(0);
      } else {
        clearLocal(userId, date);
        setStatus(c.entry ? "saved" : "clean");
      }
    },
    [conflict, persistLocalNow, scheduleSave, userId, date],
  );

  // 選んだ設定をすぐ表に出す（サーバへの反映は列の中で順に）
  const visibility: Visibility = pendingVisibility;
  return {
    text,
    direction,
    entry,
    visibility,
    status,
    notice,
    conflict,
    neighbors,
    loaded: status !== "loading",
    onInput,
    setDirection,
    setVisibility,
    resolve,
    flush,
  };
}
