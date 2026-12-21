"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type OwnDraft, type OwnEntry } from "@/lib/api";
import { CONFIG, type Direction, type Visibility } from "@/lib/config";
import { clearLocal, loadLocal, saveLocal } from "@/lib/draftStore";
import { fullDate, monthDay } from "@/lib/dates";

/**
 * 執筆画面。
 *
 * 保存は三層（docs/DESIGN.md §7.1）：
 *   1. 入力のたびに端末へ退避（localStorage）     … 通信できなくても、閉じても消えない
 *   2. 入力が止まったらサーバの下書きへ           … 別の端末でも続きが書ける
 *   3. 「綴じる」で本文へ                          … 読者に見えるのはここだけ
 *
 * 設計上の約束：
 * - 通信（下書き保存・綴じる・破棄・読み込み）はすべて一本の列に並べて順に実行する。
 *   同時に走らないので、版番号の取り違えや「綴じた直後に古い保存が届く」競合が起きない。
 * - 端末どうしの競合は版番号（revision / draft_revision）で検出し、時刻では判断しない。
 * - サーバと端末の状態の突き合わせは reconcile() の一か所だけで行う。中身が同じなら黙って版を取り込む。
 * - IME の変換中でも保存は止めない（外から textarea の値を書き換えないことだけを守る）。
 */

type SaveState =
  | "loading"
  | "empty"
  | "local" // 端末にだけ保存
  | "syncing"
  | "drafted" // サーバの下書きに保存済み
  | "offline"
  | "committing"
  | "committed" // 本文と同じ
  | "conflict"
  | "error";

interface Side {
  label: string;
  text: string;
  direction: Direction;
  /** この側を選んだらサーバの下書きを消す（本文を残すとき） */
  dropsDraft: boolean;
}

interface Conflict {
  a: Side;
  b: Side;
  entry: OwnEntry | null;
  draft: OwnDraft | null;
}

const STATUS_LABEL: Record<SaveState, string> = {
  loading: "",
  empty: "",
  local: "この端末に保存",
  syncing: "保存しています",
  drafted: "下書きを保存しました",
  offline: "この端末に保存（オフライン）",
  committing: "綴じています",
  committed: "綴じてあります",
  conflict: "別の端末の原稿があります",
  error: "保存できませんでした",
};

export function Editor({
  userId,
  date,
  today,
  defaultDirection,
  backHref,
  backLabel,
  autoFocus = false,
}: {
  userId: string;
  date: string;
  today: string;
  defaultDirection: Direction;
  /** 左上の行き先。省略時は、綴じた日なら本として読む画面、まだなら暦 */
  backHref?: string;
  /** 矢印の代わりに出す言葉（ひらいてすぐの画面など、戻る先がないとき） */
  backLabel?: string;
  /** 読み込めたら、すぐ書けるようにカーソルを置く */
  autoFocus?: boolean;
}) {
  const [text, setText] = useState("");
  const [direction, setDirection] = useState<Direction>(defaultDirection);
  const [entry, setEntry] = useState<OwnEntry | null>(null);
  const [hasServerDraft, setHasServerDraft] = useState(false);
  const [pendingVisibility, setPendingVisibility] = useState<Visibility>("private");
  const [state, setState] = useState<SaveState>("loading");
  const [ready, setReady] = useState(false); // サーバと突き合わせ済み（綴じてよい）
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [typing, setTyping] = useState(false);
  const [justCommitted, setJustCommitted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const taRef = useRef<HTMLTextAreaElement>(null);

  // ひらいてすぐ書けるように：読み込めたら一度だけ、文の終わりにカーソルを置く
  const focused = useRef(false);
  useEffect(() => {
    if (!autoFocus || focused.current || state === "loading") return;
    focused.current = true;
    const ta = taRef.current;
    if (!ta) return;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }, [autoFocus, state]);
  /** 非同期処理から常に最新を読むための値 */
  const s = useRef({
    text: "",
    direction: defaultDirection as Direction,
    baseRevision: 0,
    baseDraftRevision: 0,
    dirty: false,
    blocked: true, // 突き合わせ前・競合中はサーバへ送らない
    entry: null as OwnEntry | null,
  });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const loadedOnce = useRef(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** 通信を一列に並べる */
  const enqueue = useCallback(<T,>(op: () => Promise<T>): Promise<T | undefined> => {
    const p = queue.current.then(op, op);
    queue.current = p.catch(() => undefined);
    return p.catch(() => undefined);
  }, []);

  // ---------------------------------------------------------------- 端末への退避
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
      baseDraftRevision: v.baseDraftRevision,
      dirty: true,
      savedAt: Date.now(),
    });
  }, [userId, date]);

  /** キー入力ごとの退避は少し間引く（長文で IME が重くならないように）。離れるときは即時 */
  const persistLocalSoon = useCallback(() => {
    if (localTimer.current) return;
    localTimer.current = setTimeout(persistLocalNow, 150);
  }, [persistLocalNow]);

  const setEntryBoth = (e: OwnEntry | null) => {
    s.current.entry = e;
    setEntry(e);
  };

  // ---------------------------------------------------------------- 突き合わせ
  /**
   * サーバの状態（本文・下書き）と、手元の状態（dirty なら未送信の原稿あり）を一つにする。
   * 読み込み時・409 を受けたとき・オンライン復帰時に使う。
   */
  const reconcile = useCallback(
    (
      serverEntry: OwnEntry | null,
      serverDraft: OwnDraft | null,
      mine: { text: string; direction: Direction } | null,
      /** 利用者が「こちらを残す」と選んだ：サーバの最新版を基準に、この原稿を送り直す */
      force = false,
    ) => {
      const v = s.current;
      setEntryBoth(serverEntry);
      setHasServerDraft(serverDraft !== null);
      const entryRev = serverEntry?.revision ?? 0;
      const draftRev = serverDraft?.draft_revision ?? 0;
      const server = serverDraft
        ? { text: serverDraft.content, direction: serverDraft.writing_direction }
        : serverEntry
          ? { text: serverEntry.content, direction: serverEntry.writing_direction }
          : null;

      const adopt = (t: string, d: Direction, dirty: boolean, st: SaveState) => {
        Object.assign(v, { text: t, direction: d, baseRevision: entryRev, baseDraftRevision: draftRev, dirty, blocked: false });
        setText(t);
        setDirection(d);
        setConflict(null);
        setReady(true);
        setState(st);
        if (dirty) {
          persistLocalNow();
        } else {
          clearLocal(userId, date);
        }
      };

      if (mine && force) {
        adopt(mine.text, mine.direction, true, "local");
        return;
      }

      if (mine) {
        // 同じ中身なら版だけ取り込む（自分の keepalive 送信が届いていた場合など）
        if (server && server.text === mine.text && server.direction === mine.direction) {
          adopt(mine.text, mine.direction, false, serverDraft ? "drafted" : "committed");
          return;
        }
        // サーバに何もない（別端末で破棄・削除された）か、手元の原稿が前提とした版のまま
        if (!server) {
          adopt(mine.text, mine.direction, true, "local");
          return;
        }
        v.blocked = true;
        setReady(false);
        setText(mine.text);
        setDirection(mine.direction);
        setConflict({
          a: { label: "この端末の原稿", text: mine.text, direction: mine.direction, dropsDraft: false },
          b: {
            label: serverDraft ? "保存されている下書き" : "別の端末で綴じた本文",
            text: server.text,
            direction: server.direction,
            dropsDraft: false,
          },
          entry: serverEntry,
          draft: serverDraft,
        });
        setState("conflict");
        return;
      }

      if (serverDraft) {
        // 下書きが、いまの本文より前の版をもとにしている（別端末で綴じられた）
        if (serverEntry && serverDraft.base_revision !== serverEntry.revision && serverDraft.content !== serverEntry.content) {
          v.blocked = true;
          setReady(false);
          setText(serverDraft.content);
          setDirection(serverDraft.writing_direction);
          setConflict({
            a: { label: "以前の下書き", text: serverDraft.content, direction: serverDraft.writing_direction, dropsDraft: false },
            b: { label: "あとから綴じた本文", text: serverEntry.content, direction: serverEntry.writing_direction, dropsDraft: true },
            entry: serverEntry,
            draft: serverDraft,
          });
          setState("conflict");
          return;
        }
        adopt(serverDraft.content, serverDraft.writing_direction, false, "drafted");
      } else if (serverEntry) {
        adopt(serverEntry.content, serverEntry.writing_direction, false, "committed");
      } else {
        adopt("", defaultDirection, false, "empty");
      }
    },
    [userId, date, defaultDirection, persistLocalNow],
  );

  // ---------------------------------------------------------------- 読み込み
  const load = useCallback(
    () =>
      enqueue(async () => {
        const v = s.current;
        let data: { entry: OwnEntry | null; draft: OwnDraft | null };
        try {
          data = await api("GET", `/api/me/entries/${date}`);
        } catch {
          // オフライン：端末の退避があれば書き続けられる。基準の版が不明なので送らない
          if (!loadedOnce.current) {
            const local = loadLocal(userId, date);
            Object.assign(v, local
              ? { text: local.content, direction: local.direction, baseRevision: local.baseRevision, baseDraftRevision: local.baseDraftRevision, dirty: local.dirty }
              : { text: "", direction: defaultDirection });
            setText(v.text);
            setDirection(v.direction);
          }
          v.blocked = true;
          setReady(false);
          setState("offline");
          return;
        }
        // 手元に未送信の原稿があるか：画面上（dirty）か、端末の退避
        let mine: { text: string; direction: Direction } | null = null;
        if (v.dirty) mine = { text: v.text, direction: v.direction };
        else {
          const local = loadLocal(userId, date);
          if (local?.dirty) mine = { text: local.content, direction: local.direction };
        }
        loadedOnce.current = true;
        reconcile(data.entry, data.draft, mine);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enqueue, date, userId, defaultDirection, reconcile],
  );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------- 下書きの同期
  const sync = useCallback(
    (opts: { keepalive?: boolean } = {}) =>
      enqueue(async () => {
        const v = s.current;
        if (v.blocked || !v.dirty) return;
        const sent = { text: v.text, direction: v.direction };
        setState("syncing");
        try {
          const r = await api<{ draft_revision: number }>(
            "PUT",
            `/api/me/drafts/${date}`,
            {
              content: sent.text,
              writing_direction: sent.direction,
              base_revision: v.baseRevision,
              base_draft_revision: v.baseDraftRevision,
            },
            opts.keepalive ? { keepalive: true } : undefined,
          );
          v.baseDraftRevision = r.draft_revision;
          setHasServerDraft(true);
          if (v.text === sent.text && v.direction === sent.direction) {
            v.dirty = false;
            clearLocal(userId, date);
            setState("drafted");
          } else {
            setState("local");
            persistLocalNow();
          }
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            const { entry, draft } = e.body as { entry: OwnEntry | null; draft: OwnDraft | null };
            reconcile(entry, draft, { text: v.text, direction: v.direction });
          } else if (e instanceof ApiError && e.status === 400) {
            setState("error");
            setNotice(e.code === "too_long" ? `${CONFIG.maxEntryChars.toLocaleString()}字までです` : "保存できない内容です");
          } else {
            setState("offline");
          }
        }
      }),
    [enqueue, date, userId, reconcile, persistLocalNow],
  );

  const scheduleSync = useCallback(
    (ms: number = CONFIG.draftDebounceMs) => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
      syncTimer.current = setTimeout(() => {
        syncTimer.current = null;
        void sync();
      }, ms);
    },
    [sync],
  );

  // 画面に戻った・オンラインに戻った：未送信なら送り、そうでなければ最新を読み直す
  useEffect(() => {
    const resume = () => {
      const v = s.current;
      if (conflictOpen.current) return;
      if (v.blocked || !v.dirty) void load();
      else void sync();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") resume();
      else leave();
    };
    // 離れるとき：端末に退避し、送れるならサーバにも（応答は列の中で処理される）
    const leave = () => {
      if (syncTimer.current) {
        clearTimeout(syncTimer.current);
        syncTimer.current = null;
      }
      persistLocalNow();
      if (s.current.dirty && !s.current.blocked) void sync({ keepalive: true });
    };
    window.addEventListener("online", resume);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("online", resume);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onVis);
      leave();
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, [load, sync, persistLocalNow]);

  const conflictOpen = useRef(false);
  conflictOpen.current = conflict !== null;

  // ---------------------------------------------------------------- 入力
  const onInput = (value: string) => {
    setText(value);
    setNotice(null);
    setJustCommitted(false);
    const v = s.current;
    v.text = value;
    v.dirty = true;
    persistLocalSoon();
    if (!v.blocked) {
      setState("local");
      scheduleSync();
    }
    // 縦書き：末尾を書いているときは、最新の行（左端）へ追従する
    const ta = taRef.current;
    if (ta && v.direction === "vertical" && ta.selectionEnd >= value.length - 1) {
      requestAnimationFrame(() => {
        ta.scrollLeft = -ta.scrollWidth;
      });
    }
    // 書いている間は周りを静かにする
    setTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), CONFIG.focusFadeMs);
  };

  const changeDirection = (d: Direction) => {
    if (d === direction) return;
    setDirection(d);
    const v = s.current;
    v.direction = d;
    v.dirty = true;
    persistLocalNow();
    if (!v.blocked) {
      setState("local");
      scheduleSync(300);
    }
    requestAnimationFrame(() => taRef.current?.focus());
  };

  // ---------------------------------------------------------------- 綴じる
  const commit = () => {
    if (syncTimer.current) {
      clearTimeout(syncTimer.current);
      syncTimer.current = null;
    }
    // 送信中の下書き保存が終わってから（列に並ぶ）
    void enqueue(async () => {
      const v = s.current;
      if (v.blocked || !v.text.trim()) return;
      setState("committing");
      const sent = { text: v.text, direction: v.direction };
      try {
        const r = await api<{ entry: OwnEntry; draft: OwnDraft | null }>("PUT", `/api/me/entries/${date}`, {
          content: sent.text,
          writing_direction: sent.direction,
          base_revision: v.baseRevision,
          base_draft_revision: v.baseDraftRevision,
          ...(v.baseRevision === 0 ? { visibility: pendingVisibility } : {}),
        });
        setEntryBoth(r.entry);
        v.baseRevision = r.entry.revision;
        // 別端末の新しい下書きが残っている場合は 0 にしておき、次の保存で競合として見せる
        v.baseDraftRevision = 0;
        setHasServerDraft(r.draft !== null);
        if (v.text === sent.text && v.direction === sent.direction) {
          v.text = r.entry.content; // 末尾の空白などはサーバで整えられる
          setText(r.entry.content);
          v.dirty = false;
          clearLocal(userId, date);
          setState("committed");
          setJustCommitted(true);
        } else {
          v.dirty = true;
          setState("local");
          scheduleSync();
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          const { entry, draft } = e.body as { entry: OwnEntry | null; draft: OwnDraft | null };
          // 綴じようとした原稿は必ず手元に残す
          reconcile(entry, draft, sent);
        } else if (e instanceof ApiError && e.status === 400) {
          setState("error");
          setNotice(
            e.code === "too_long"
              ? `${CONFIG.maxEntryChars.toLocaleString()}字までです`
              : e.code === "future_date"
                ? "まだ来ていない日には綴じられません"
                : "綴じられませんでした",
          );
        } else {
          v.dirty = true;
          persistLocalNow();
          setState("offline");
          setNotice("通信できませんでした。原稿はこの端末に残っています");
        }
      }
    });
  };

  // ---------------------------------------------------------------- 競合の解消
  const resolve = (side: Side) => {
    if (!conflict) return;
    const { entry: e, draft: d } = conflict;
    setConflict(null);
    void enqueue(async () => {
      if (side.dropsDraft && d) {
        try {
          await api("DELETE", `/api/me/drafts/${date}`);
        } catch {
          setNotice("下書きを片付けられませんでした");
        }
        reconcile(e, null, null);
        return;
      }
      // 選んだ原稿を、サーバの最新の版を基準にして送り直す（下書きの基準版も新しくなる）
      reconcile(e, d, { text: side.text, direction: side.direction }, true);
      scheduleSync(0);
    });
  };

  // ---------------------------------------------------------------- 破棄
  const discardDraft = () => {
    if (!window.confirm(entry ? "書きかけの原稿を破棄して、綴じた本文に戻しますか？" : "書きかけの原稿を破棄しますか？")) return;
    if (syncTimer.current) {
      clearTimeout(syncTimer.current);
      syncTimer.current = null;
    }
    void enqueue(async () => {
      try {
        await api("DELETE", `/api/me/drafts/${date}`);
      } catch {
        setNotice("破棄できませんでした。もう一度お試しください");
        return;
      }
      s.current.dirty = false;
      clearLocal(userId, date);
      reconcile(s.current.entry, null, null);
    });
  };

  // ---------------------------------------------------------------- ひらく・とじる
  const visibility: Visibility = entry ? entry.visibility : pendingVisibility;
  const toggleVisibility = () => {
    const next: Visibility = visibility === "public" ? "private" : "public";
    if (!entry) {
      setPendingVisibility(next);
      return;
    }
    void enqueue(async () => {
      try {
        const r = await api<{ entry: OwnEntry }>("PATCH", `/api/me/entries/${date}/visibility`, { visibility: next });
        setEntryBoth(r.entry);
        if (next === "public" && s.current.dirty) setNotice("綴じてある本文が公開されました");
      } catch {
        setNotice("切り替えられませんでした");
      }
    });
  };

  // ---------------------------------------------------------------- 表示
  // キーボードが出ても紙面が隠れないよう、見えている範囲に合わせる
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const set = () => {
      root.style.setProperty("--vvh", `${vv.height}px`);
      root.style.setProperty("--vvtop", `${vv.offsetTop}px`);
    };
    set();
    vv.addEventListener("resize", set);
    vv.addEventListener("scroll", set);
    return () => {
      vv.removeEventListener("resize", set);
      vv.removeEventListener("scroll", set);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvtop");
    };
  }, []);

  const chars = countGraphemes(text);
  const vertical = direction === "vertical";
  const isFuture = date > today;
  const late = date < today;
  const unchanged = entry !== null && text === entry.content && direction === entry.writing_direction;
  const canCommit = ready && !isFuture && state !== "committing" && text.trim().length > 0 && !unchanged;
  const hasDraft = hasServerDraft || (entry !== null && !unchanged && state !== "loading");

  return (
    <div className={`editor ${vertical ? "editor--vertical" : ""} ${typing ? "is-typing" : ""}`}>
      <header className="editor__bar editor__bar--top">
        <Link
          href={backHref ?? (entry ? `/read/${date}` : `/book/${date.slice(0, 4)}`)}
          className="editor__back"
          aria-label={backLabel ?? "戻る"}
        >
          {backLabel ?? "←"}
        </Link>
        <div className="editor__date">
          <span>{fullDate(date)}</span>
          {late && (
            <span className="editor__late">
              {entry ? (entry.late ? `${monthDay(entry.recorded_date)} 記録` : "") : `${monthDay(today)}の記録になります`}
            </span>
          )}
        </div>
        <div className="segmented" role="group" aria-label="文字の向き">
          <button type="button" aria-pressed={!vertical} onClick={() => changeDirection("horizontal")}>
            横
          </button>
          <button type="button" aria-pressed={vertical} onClick={() => changeDirection("vertical")}>
            縦
          </button>
        </div>
      </header>

      <div className="editor__paper">
        {isFuture ? (
          <p className="editor__message">まだ来ていない日です。</p>
        ) : (
          <textarea
            ref={taRef}
            className={`editor__textarea prose ${vertical ? "prose--vertical" : ""}`}
            value={text}
            onChange={(e) => onInput(e.target.value)}
            placeholder={state === "loading" ? "" : vertical ? "今日のことを、縦に。" : "今日のことを。"}
            readOnly={state === "loading" || conflict !== null}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label={`${fullDate(date)}の文章`}
          />
        )}
        {justCommitted && (
          <div className="editor__stamp" role="status">
            <span className="hanko">綴</span>
            <Link href={`/read/${date}`} className="text-btn small">
              本として読む
            </Link>
          </div>
        )}
      </div>

      <footer className="editor__bar editor__bar--bottom">
        <div className="editor__meta">
          <span className="editor__count">
            {chars.toLocaleString()}
            <span className="faint">字</span>
          </span>
          <span className={`editor__status ${state === "syncing" || state === "local" ? "is-pending" : ""}`} aria-live="polite">
            {notice ?? STATUS_LABEL[state]}
          </span>
        </div>
        <div className="editor__actions">
          {hasDraft && (
            <button type="button" className="text-btn small" onClick={discardDraft}>
              破棄
            </button>
          )}
          <button
            type="button"
            className={`visibility ${visibility === "public" ? "is-public" : ""}`}
            onClick={toggleVisibility}
            aria-pressed={visibility === "public"}
            title={visibility === "public" ? "誰でも読めます" : "あなただけが読めます"}
          >
            <span className="visibility__dot" aria-hidden />
            {visibility === "public" ? "公開" : "非公開"}
          </button>
          <button type="button" className="btn btn--shu" onClick={commit} disabled={!canCommit}>
            綴じる
          </button>
        </div>
      </footer>

      {conflict && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
          <div className="sheet fade-in">
            <h2 id="conflict-title" className="sheet__title">
              原稿が二つあります
            </h2>
            <p className="muted small">別の端末で書かれた原稿があります。どちらを残しますか。</p>
            <div className="sheet__compare">
              {[conflict.a, conflict.b].map((side) => (
                <section key={side.label}>
                  <h3 className="sheet__label">{side.label}</h3>
                  <p className="sheet__excerpt">{excerpt(side.text)}</p>
                  <button type="button" className="text-btn" onClick={() => resolve(side)}>
                    こちらを残す
                  </button>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function excerpt(s: string) {
  const a = Array.from(s.trim());
  return a.length > 120 ? a.slice(0, 120).join("") + "…" : a.join("") || "（空白）";
}

let segmenter: Intl.Segmenter | null = null;
function countGraphemes(s: string): number {
  // 末尾の空白は綴じるときに除かれるので数えない
  const t = s.trimEnd();
  if (!segmenter) segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  let n = 0;
  for (const _ of segmenter.segment(t)) n++;
  return n;
}
