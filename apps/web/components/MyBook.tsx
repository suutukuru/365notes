"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, type OwnWork, type Profile } from "@/lib/api";
import { CONFIG } from "@/lib/config";
import { addDays, dayLabel, dayNumber, kanjiMonthDay, monthDay, todayIn, weekday } from "@/lib/dates";
import { pageOfOffset, paginate } from "@/lib/paginate";
import { countGraphemes } from "@/lib/text";
import { STATUS_LABEL, usePart } from "@/lib/usePart";
import { rememberWork, workTitle } from "@/lib/works";
import { BookOpening, shouldPlayOpening } from "./BookOpening";
import { Cover } from "./Cover";
import { Shell, TabBar } from "./Masthead";

/**
 * 書いている作品の本。一日が一頁（長い日は数頁）で、頁をめくると前の日・次の日へ。
 * 頁をさわると、その場で書ける（書く画面と読む画面を分けない）。書いた文字はそのまま本に残る。
 * 読者に見せるのは、頁の足もとの「この日を出す」を押したときだけ。
 *
 * 文字の向きと綴じ方向は作品ごと：縦書きの本は右から左へめくる。
 * 白紙の日を並べるかどうかは、この端末の設定（bookShowsBlank）。
 */

const BLANK_KEY = "365notes:book-blank";
export function bookShowsBlank(): boolean {
  try {
    return localStorage.getItem(BLANK_KEY) !== "hide";
  } catch {
    return true;
  }
}
export function setBookShowsBlank(show: boolean) {
  try {
    localStorage.setItem(BLANK_KEY, show ? "show" : "hide");
  } catch {}
}

type Enter = "first" | "last";
type N = { prev: number | null; next: number | null };

export function MyBook({
  userId,
  profile,
  work: initialWork,
  startDay,
  opening = false,
}: {
  userId: string;
  profile: Profile;
  work: OwnWork;
  /** はじめに開く日。なければ今日 */
  startDay?: number;
  /** 本を開く演出：tap = 閉じた本を置いて待つ / auto = すぐ開く */
  opening?: "tap" | "auto" | false;
}) {
  const [work, setWork] = useState(initialWork);
  const binding = work.writing_direction;
  const dayToday = useCallback(() => dayNumber(work.start_date, todayIn(profile.timezone)), [work.start_date, profile.timezone]);
  const [rawToday, setRawToday] = useState(dayToday);
  /** 今日の頁。書き終えた作品（365日を過ぎた）では最後の日 */
  const today = Math.min(rawToday, work.days);
  const [day, setDay] = useState(() => Math.min(startDay ?? today, today));
  const [isOpening, setIsOpening] = useState(() => !!opening && rawToday >= 1 && shouldPlayOpening(work.id));

  useEffect(() => rememberWork(work.id), [work.id]);
  // 開いたまま日付が変わっても「今日」を進める（「今日へ」で新しい頁へ）
  useEffect(() => {
    const tick = () => setRawToday(dayToday());
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [dayToday]);
  const [enter, setEnter] = useState<Enter>("first");
  const [turn, setTurn] = useState<"next" | "prev" | null>(null);
  const [editing, setEditing] = useState(false);
  const [showBlank, setShowBlank] = useState(true);
  useEffect(() => setShowBlank(bookShowsBlank()), []);

  const target = useCallback(
    (delta: 1 | -1, n: N): number | null => {
      if (showBlank) {
        const t = day + delta;
        return t >= 1 && t <= today ? t : null;
      }
      // 書いた日だけ：今日の頁はいつも開ける
      if (delta > 0) return n.next && n.next <= today ? n.next : day < today ? today : null;
      return n.prev;
    },
    [showBlank, day, today],
  );

  const leave = useCallback(
    (delta: 1 | -1, n: N) => {
      const t = target(delta, n);
      if (!t) return false;
      setTurn(delta > 0 ? "next" : "prev");
      setEnter(delta > 0 ? "first" : "last");
      setDay(t);
      return true;
    },
    [target],
  );

  /** 作品を公開する・非公開に戻す */
  const setPublic = useCallback(
    async (visibility: "public" | "private") => {
      const r = await api<{ work: OwnWork }>("PATCH", `/api/me/works/${work.id}`, { visibility });
      setWork(r.work);
    },
    [work.id],
  );

  // まだ始まっていない作品（来年の1月1日からなど）
  if (rawToday < 1) {
    return (
      <Shell>
        <main className="page fade-in">
          <div className="hero">
            <Cover id={work.id} title={work.title} />
            <p className="hero__title" style={{ marginTop: "1.6rem" }}>
              {kanjiMonthDay(work.start_date)}に、はじまります
            </p>
            <p className="hero__lead">あと{1 - rawToday}日。その日になったら、第一日の頁が開きます。</p>
            <Link href="/works" className="btn btn--ghost">
              ほかの作品をひらく
            </Link>
          </div>
        </main>
      </Shell>
    );
  }

  return (
    <div className={`book book--${binding} ${editing ? "is-editing" : ""}`}>
      {!editing && (
        <header className="book__bar">
          <Link href="/works" className="book__toc">
            作品
          </Link>
          <Link href="/toc" className="book__title">
            {workTitle(work)}
          </Link>
          {day !== today ? (
            <button
              type="button"
              className="book__today"
              onClick={() => {
                setTurn("next");
                setEnter("first");
                setDay(today);
              }}
            >
              {rawToday > work.days ? "最後の日へ" : "今日へ"}
            </button>
          ) : (
            <span className="book__today" aria-hidden />
          )}
        </header>
      )}
      <DayLeaf
        key={day}
        userId={userId}
        work={work}
        day={day}
        isToday={day === rawToday}
        enter={enter}
        turn={turn}
        editing={editing}
        setEditing={setEditing}
        onEdge={leave}
        canGo={(d, n) => target(d, n) !== null}
        setPublic={setPublic}
      />
      {!editing && <TabBar />}
      {isOpening && <BookOpening work={work} today={today} auto={opening === "auto"} onOpen={setDay} onDone={() => setIsOpening(false)} />}
    </div>
  );
}

function DayLeaf({
  userId,
  work,
  day,
  isToday,
  enter,
  turn,
  editing,
  setEditing,
  onEdge,
  canGo,
  setPublic,
}: {
  userId: string;
  work: OwnWork;
  day: number;
  isToday: boolean;
  enter: Enter;
  turn: "next" | "prev" | null;
  editing: boolean;
  setEditing: (v: boolean) => void;
  onEdge: (delta: 1 | -1, n: N) => boolean;
  canGo: (delta: 1 | -1, n: N) => boolean;
  setPublic: (v: "public" | "private") => Promise<void>;
}) {
  const leaf = usePart({ userId, workId: work.id, day });
  const binding = work.writing_direction;
  const vertical = binding === "vertical";
  const bodyRef = useRef<HTMLDivElement>(null);
  const measurerRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [layout, setLayout] = useState<{ breaks: number[]; inline: number; block: number; perPage: number; lh: number } | null>(null);
  const [page, setPage] = useState(0);
  const [subTurn, setSubTurn] = useState<"next" | "prev" | null>(null);
  const [asking, setAsking] = useState(false);
  const entered = useRef(false);
  const anchor = useRef<number | null>(null); // 書き終えたときのカーソル位置

  // ------------------------------------------------------------ 頁割り（読んでいるとき）
  const measure = useCallback(() => {
    const body = bodyRef.current;
    const measurer = measurerRef.current;
    if (!body || !measurer) return;
    const w = body.clientWidth;
    const h = body.clientHeight;
    if (!w || !h) return;
    const fontPx = parseFloat(getComputedStyle(measurer).fontSize) || 17;
    // 1行の長さは読みやすさの上限で止める（横書き約34字、縦書き約38字）
    const inline = Math.floor(vertical ? Math.min(h, fontPx * 1.04 * 38) : Math.min(w, fontPx * 1.04 * 34));
    const r = paginate({
      text: leaf.text,
      direction: binding,
      inlineSize: inline,
      blockSize: vertical ? w : h,
      firstPageReservedLines: 0,
      measurer,
    });
    setLayout({ breaks: r.breaks, inline, block: r.linesPerPage * r.lineHeight, perPage: r.linesPerPage, lh: r.lineHeight });
    // 書き終えたときは、書いていた位置の頁を開く
    if (anchor.current !== null) {
      setPage(pageOfOffset(r.breaks, Math.max(0, anchor.current - 1)));
      anchor.current = null;
    }
  }, [leaf.text, binding, vertical]);

  useLayoutEffect(() => {
    if (editing || !leaf.loaded) return;
    let cancelled = false;
    document.fonts.ready.then(() => !cancelled && measure());
    const ro = new ResizeObserver(() => measure());
    if (bodyRef.current) ro.observe(bodyRef.current);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [measure, editing, leaf.loaded]);

  const pages = layout ? Math.max(1, layout.breaks.length - 1) : 1;
  // 前の日からめくってきたときは、その日の最後の頁から
  useEffect(() => {
    if (!layout || entered.current) return;
    entered.current = true;
    setPage(enter === "last" ? pages - 1 : 0);
  }, [layout, enter, pages]);
  useEffect(() => setPage((p) => Math.min(p, pages - 1)), [pages]);

  const go = useCallback(
    (delta: 1 | -1) => {
      if (editing) return;
      const n = page + delta;
      if (n >= 0 && n < pages) {
        setSubTurn(delta > 0 ? "next" : "prev");
        setPage(n);
        return;
      }
      if (!canGo(delta, leaf.neighbors)) return;
      leaf.flush();
      onEdge(delta, leaf.neighbors);
    },
    [editing, page, pages, onEdge, canGo, leaf],
  );

  // キーボード：綴じ方向に合わせる（縦書きの本は ← が次）
  useEffect(() => {
    if (editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea")) return;
      if (e.key === "ArrowLeft") go(binding === "vertical" ? 1 : -1);
      else if (e.key === "ArrowRight") go(binding === "vertical" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, binding, editing]);

  // ------------------------------------------------------------ 書く（その場で）
  // さわった操作の中で textarea を出してすぐ focus する（iOS は操作の外の focus ではキーボードを出さない）
  const startEditing = () => {
    if (!leaf.loaded || leaf.conflict) return;
    flushSync(() => setEditing(true));
    const ta = taRef.current;
    if (!ta) return;
    ta.focus({ preventScroll: true });
    // 読んでいた頁の終わりにカーソルを置き、その位置まで送る
    const end = layout && page < pages - 1 ? layout.breaks[page + 1]! : ta.value.length;
    ta.setSelectionRange(end, end);
    if (layout) {
      const offset = page * layout.perPage * layout.lh;
      if (vertical) ta.scrollLeft = -offset;
      else ta.scrollTop = offset;
    }
  };

  const finish = () => {
    const ta = taRef.current;
    leaf.flush();
    if (ta) anchor.current = ta.selectionEnd;
    entered.current = true;
    setEditing(false);
  };

  // キーボードが出ても紙面が隠れないよう、見えている範囲に合わせる
  useEffect(() => {
    if (!editing) return;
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
  }, [editing]);

  const onInput = (value: string) => {
    leaf.onInput(value);
    const ta = taRef.current;
    // 縦書き：末尾を書いているときは、最新の行（左端）へ追従する
    if (ta && vertical && ta.selectionEnd >= value.length - 1) {
      requestAnimationFrame(() => {
        ta.scrollLeft = -ta.scrollWidth;
      });
    }
  };

  // ------------------------------------------------------------ 指でめくる・さわって書く
  const pointer = useRef<{ x: number; y: number; t: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (editing) return;
    pointer.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const st = pointer.current;
    pointer.current = null;
    if (!st || editing) return;
    if ((e.target as HTMLElement).closest("a,button")) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const forward = binding === "vertical" ? dx > 0 : dx < 0;
      go(forward ? 1 : -1);
      return;
    }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - st.t < 500) {
      // 頁の端をさわると、紙の本のようにめくる。真ん中をさわると書く
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      if (x < 0.16) go(binding === "vertical" ? 1 : -1);
      else if (x > 0.84) go(binding === "vertical" ? -1 : 1);
      else startEditing();
    }
  };

  const pageText = useMemo(() => {
    if (!layout) return "";
    return leaf.text.slice(layout.breaks[page], layout.breaks[page + 1]);
  }, [layout, page, leaf.text]);

  const empty = !leaf.text.trim();
  const date = addDays(work.start_date, day - 1);
  const chars = countGraphemes(leaf.text);
  const fwdLabel = "次の日へ";
  const backLabel = "前の日へ";
  // ------------------------------------------------------------ 出す・ひっこめる
  const released = !!leaf.part?.released;
  const changed = !!leaf.part?.changed;
  /** ほかの人がいま読めるか */
  const live = released && work.visibility === "public";
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setFailed(null);
    try {
      await f();
    } catch {
      setFailed("作品を公開できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  // 先に文を出してから作品を公開する（途中で失敗しても、出していない文が見えることはない）
  const releaseNow = () =>
    run(async () => {
      if ((!released || changed) && !empty && !(await leaf.setReleased(true))) return;
      if (work.visibility === "private") await setPublic("public");
    });
  const withdraw = () => run(async () => void (await leaf.setReleased(false)));

  const arrows =
    binding === "vertical"
      ? [
          { d: 1 as const, glyph: "‹", label: fwdLabel },
          { d: -1 as const, glyph: "›", label: backLabel },
        ]
      : [
          { d: -1 as const, glyph: "‹", label: backLabel },
          { d: 1 as const, glyph: "›", label: fwdLabel },
        ];
  const canMove = (d: 1 | -1) => (d > 0 ? page < pages - 1 : page > 0) || canGo(d, leaf.neighbors);

  const heading = (
    <header className="leaf__head">
      <span className="leaf__date">{dayLabel(day)}</span>
      <span className="leaf__sub">
        {vertical ? kanjiMonthDay(date) : monthDay(date)}（{weekday(date)}）{isToday ? "・今日" : ""}
      </span>
    </header>
  );

  return (
    <>
      <main
        className={`leaf ${vertical ? "leaf--vertical" : "leaf--horizontal"} ${turn ? `turn-${turn}` : ""}`}
        style={{ "--turn-ms": `${CONFIG.pageTurnMs}ms` } as React.CSSProperties}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        aria-label={`${dayLabel(day)}の頁`}
      >
        {heading}
        <div className="leaf__body" ref={bodyRef}>
          <div ref={measurerRef} className={`prose ${vertical ? "prose--vertical" : ""} leaf__measurer`} aria-hidden />
          {editing ? (
            <textarea
              ref={taRef}
              className={`leaf__ta prose ${vertical ? "prose--vertical" : ""}`}
              style={vertical ? { height: layout?.inline } : { width: layout?.inline }}
              value={leaf.text}
              onChange={(e) => onInput(e.target.value)}
              placeholder={day === 1 ? "書き出しを。" : "続きを。"}
              readOnly={leaf.conflict !== null}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-label={`${dayLabel(day)}の文章`}
            />
          ) : !leaf.loaded ? null : empty ? (
            <button type="button" className="leaf__blank" onClick={startEditing}>
              {day === 1 ? "書き出しを、ここに。" : isToday ? "今日の続きを、ここに。" : "この日の分を、ここに。"}
              <small>さわると書けます</small>
            </button>
          ) : (
            layout && (
              <div
                key={page}
                className={`prose ${vertical ? "prose--vertical" : ""} leaf__text ${subTurn ? `turn-${subTurn}` : ""}`}
                style={vertical ? { height: layout.inline, width: layout.block } : { width: layout.inline, height: layout.block }}
              >
                {pageText}
              </div>
            )
          )}
        </div>
      </main>

      {editing ? (
        <footer className="leaf__tools">
          <div className="leaf__meta">
            <span className="leaf__count">
              {chars.toLocaleString()}
              <span className="faint">字</span>
            </span>
            <span className={`leaf__status ${leaf.status === "saving" || leaf.status === "local" ? "is-pending" : ""}`} aria-live="polite">
              {leaf.notice ?? STATUS_LABEL[leaf.status]}
            </span>
          </div>
          <button type="button" className="btn btn--primary leaf__done" onClick={finish}>
            完了
          </button>
        </footer>
      ) : (
        <footer className="leaf__foot">
          {arrows.map((a, i) => (
            <button
              key={a.d}
              type="button"
              className="leaf__arrow"
              style={{ order: i === 0 ? 0 : 2 }}
              onClick={() => go(a.d)}
              disabled={!canMove(a.d)}
              aria-label={a.label}
            >
              {a.glyph}
            </button>
          ))}
          <div className="leaf__folio" style={{ order: 1 }}>
            <span>
              {day}
              <span className="faint"> ／ {work.days}</span>
            </span>
            {pages > 1 && <span className="faint">（{page + 1}／{pages}）</span>}
            {leaf.loaded && (leaf.part?.released || !empty) && (
              <button type="button" className={`visibility ${live && !changed ? "is-public" : ""}`} onClick={() => setAsking(true)}>
                <span className="visibility__dot" aria-hidden />
                {!released ? "この日を出す" : changed && !empty ? "直しを出す" : live ? "公開中" : "作品は非公開"}
              </button>
            )}
            {(failed ?? leaf.notice) && <span className="leaf__notice">{failed ?? leaf.notice}</span>}
          </div>
        </footer>
      )}

      {asking && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="release-title" onClick={() => setAsking(false)}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="release-title" className="sheet__title">
              {released && empty ? `${dayLabel(day)}をひっこめますか` : !released
                ? `${dayLabel(day)}を出しますか`
                : changed && !empty
                  ? "書き直した文を出しますか"
                  : live
                    ? `${dayLabel(day)}は公開中です`
                    : "この作品は非公開です"}
            </h2>
            <p className="muted small">
              {released && empty
                ? "手元の頁は空ですが、前に出した文が残っています。読めないようにするには、ひっこめてください。"
                : work.visibility === "private"
                ? `『${workTitle(work)}』はまだ公開していません。公開すると、みんなの本棚に並び、出した日だけが読まれます。`
                : !released
                  ? "ほかの人が読めるようになります。あとからひっこめることもできます。"
                  : changed
                    ? "いま読まれているのは、前に出したときの文です。"
                    : "書き直しても、もう一度出すまで読む人には見えません。"}
            </p>
            <div className="sheet__actions">
              {(!live || changed) && !empty && (
                <button type="button" className="btn btn--primary" disabled={busy} onClick={releaseNow}>
                  {work.visibility === "private" ? (released && !changed ? "作品を公開する" : "作品を公開して出す") : "出す"}
                </button>
              )}
              {released && (
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={withdraw}>
                  ひっこめる
                </button>
              )}
              <button type="button" className="btn btn--ghost" onClick={() => setAsking(false)}>
                やめる
              </button>
            </div>
          </div>
        </div>
      )}

      {leaf.conflict && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
          <div className="sheet fade-in">
            <h2 id="conflict-title" className="sheet__title">
              この日の頁が二つあります
            </h2>
            <p className="muted small">別の端末でも、この日の頁が書かれています。どちらを残しますか。</p>
            <div className="sheet__compare">
              {(["mine", "theirs"] as const).map((k) => {
                const side = leaf.conflict![k];
                return (
                  <section key={k}>
                    <h3 className="sheet__label">{side.label}</h3>
                    <p className="sheet__excerpt">{excerpt(side.text)}</p>
                    <button type="button" className="text-btn" onClick={() => leaf.resolve(k)}>
                      こちらを残す
                    </button>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function excerpt(s: string) {
  const a = Array.from(s.trim());
  return a.length > 120 ? a.slice(0, 120).join("") + "…" : a.join("") || "（白紙）";
}
