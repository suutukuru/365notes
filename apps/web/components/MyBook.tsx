"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, type Profile } from "@/lib/api";
import { CONFIG, type Direction } from "@/lib/config";
import { kanjiMonthDay, kanjiYear, monthDay, parts, todayIn, weekday } from "@/lib/dates";
import { pageOfOffset, paginate } from "@/lib/paginate";
import { countGraphemes } from "@/lib/text";
import { STATUS_LABEL, useDayPage } from "@/lib/useDayPage";
import { TabBar } from "./Masthead";

/**
 * 自分の本。一日が一頁（長い日は数頁）で、頁をめくると前の日・次の日へ。
 * 頁をさわると、その場で書ける（書く画面と読む画面を分けない）。書いた文字はそのまま本に残る。
 *
 * 本の綴じ方向はプロフィールの「はじめの文字の向き」に合わせる：縦書きの本は右から左へめくる。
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

const addDays = (date: string, n: number) => {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const dayOfYear = (date: string) => {
  const { y, m, d } = parts(date);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
};
const daysOfYear = (y: number) => (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 86400000;

type Enter = "first" | "last";

export function MyBook({ userId, profile, today: initialToday, start }: { userId: string; profile: Profile; today: string; start: string }) {
  const binding = profile.default_direction; // 本の綴じ方向
  const [today, setToday] = useState(initialToday);
  const [date, setDate] = useState(start > initialToday ? initialToday : start);
  // 開いたまま日付が変わっても「今日」を進める（「今日へ」で新しい頁へ）
  useEffect(() => {
    const tick = () => setToday(todayIn(profile.timezone));
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [profile.timezone]);
  const [enter, setEnter] = useState<Enter>("first");
  const [turn, setTurn] = useState<"next" | "prev" | null>(null);
  const [editing, setEditing] = useState(false);
  const [showBlank, setShowBlank] = useState(true);
  const [firstYear, setFirstYear] = useState(Number(today.slice(0, 4)));

  useEffect(() => setShowBlank(bookShowsBlank()), []);
  useEffect(() => {
    api<{ books: { year: number }[] }>("GET", "/api/me/books")
      .then((r) => r.books.length && setFirstYear(Math.min(...r.books.map((b) => b.year), Number(today.slice(0, 4)))))
      .catch(() => {});
  }, [today]);

  type N = { prev: string | null; next: string | null };
  const target = useCallback(
    (delta: 1 | -1, n: N): string | null => {
      if (showBlank) {
        if (delta > 0) return date < today ? addDays(date, 1) : null;
        const p = addDays(date, -1);
        return p >= `${firstYear}-01-01` ? p : null;
      }
      // 書いた日だけ：今日の頁はいつも開ける
      if (delta > 0) return n.next && n.next <= today ? n.next : date < today ? today : null;
      return n.prev;
    },
    [showBlank, date, today, firstYear],
  );

  const leave = useCallback(
    (delta: 1 | -1, n: N) => {
      const t = target(delta, n);
      if (!t) return false;
      setTurn(delta > 0 ? "next" : "prev");
      setEnter(delta > 0 ? "first" : "last");
      setDate(t);
      return true;
    },
    [target],
  );

  const year = Number(date.slice(0, 4));
  return (
    <div className={`book book--${binding} ${editing ? "is-editing" : ""}`}>
      {!editing && (
        <header className="book__bar">
          <Link href={`/book/${year}`} className="book__toc">
            目次
          </Link>
          <span className="book__title">{kanjiYear(year)}年の本</span>
          {date !== today ? (
            <button
              type="button"
              className="book__today"
              onClick={() => {
                setTurn(date < today ? "next" : "prev");
                setEnter("first");
                setDate(today);
              }}
            >
              今日へ
            </button>
          ) : (
            <span className="book__today" aria-hidden />
          )}
        </header>
      )}
      <DayLeaf
        key={date}
        userId={userId}
        date={date}
        today={today}
        binding={binding}
        defaultDirection={profile.default_direction}
        enter={enter}
        turn={turn}
        editing={editing}
        setEditing={setEditing}
        onEdge={leave}
        canGo={(d, n) => target(d, n) !== null}
      />
      {!editing && <TabBar />}
    </div>
  );
}

function DayLeaf({
  userId,
  date,
  today,
  binding,
  defaultDirection,
  enter,
  turn,
  editing,
  setEditing,
  onEdge,
  canGo,
}: {
  userId: string;
  date: string;
  today: string;
  binding: Direction;
  defaultDirection: Direction;
  enter: Enter;
  turn: "next" | "prev" | null;
  editing: boolean;
  setEditing: (v: boolean) => void;
  onEdge: (delta: 1 | -1, n: { prev: string | null; next: string | null }) => boolean;
  canGo: (delta: 1 | -1, n: { prev: string | null; next: string | null }) => boolean;
}) {
  const day = useDayPage({ userId, date, defaultDirection });
  const vertical = day.direction === "vertical";
  const bodyRef = useRef<HTMLDivElement>(null);
  const measurerRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [layout, setLayout] = useState<{ breaks: number[]; inline: number; block: number; perPage: number; lh: number } | null>(null);
  const [page, setPage] = useState(0);
  const [subTurn, setSubTurn] = useState<"next" | "prev" | null>(null);
  const [askPublic, setAskPublic] = useState(false);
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
      text: day.text,
      direction: day.direction,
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
  }, [day.text, day.direction, vertical]);

  useLayoutEffect(() => {
    if (editing || !day.loaded) return;
    let cancelled = false;
    document.fonts.ready.then(() => !cancelled && measure());
    const ro = new ResizeObserver(() => measure());
    if (bodyRef.current) ro.observe(bodyRef.current);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [measure, editing, day.loaded]);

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
      if (!canGo(delta, day.neighbors)) return;
      day.flush();
      onEdge(delta, day.neighbors);
    },
    [editing, page, pages, onEdge, canGo, day],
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
    if (!day.loaded || date > today || day.conflict) return;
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
    day.flush();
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
    day.onInput(value);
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
    return day.text.slice(layout.breaks[page], layout.breaks[page + 1]);
  }, [layout, page, day.text]);

  const empty = !day.text.trim();
  const late = day.entry?.late ? `${monthDay(day.entry.recorded_date)} 記録` : null;
  const chars = countGraphemes(day.text);
  const { y } = parts(date);
  const isToday = date === today;
  const fwdLabel = "次の日へ";
  const backLabel = "前の日へ";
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
  const canMove = (d: 1 | -1) => (d > 0 ? page < pages - 1 : page > 0) || canGo(d, day.neighbors);

  const heading = (
    <header className="leaf__head">
      <span className="leaf__date">{kanjiMonthDay(date)}</span>
      <span className="leaf__sub">
        {weekday(date)}曜日{isToday ? "・今日" : ""}
      </span>
      {late && <span className="leaf__late">{late}</span>}
    </header>
  );

  return (
    <>
      <main
        className={`leaf ${vertical ? "leaf--vertical" : "leaf--horizontal"} ${turn ? `turn-${turn}` : ""}`}
        style={{ "--turn-ms": `${CONFIG.pageTurnMs}ms` } as React.CSSProperties}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        aria-label={`${kanjiMonthDay(date)}の頁`}
      >
        {heading}
        <div className="leaf__body" ref={bodyRef}>
          <div ref={measurerRef} className={`prose ${vertical ? "prose--vertical" : ""} leaf__measurer`} aria-hidden />
          {editing ? (
            <textarea
              ref={taRef}
              className={`leaf__ta prose ${vertical ? "prose--vertical" : ""}`}
              style={vertical ? { height: layout?.inline } : { width: layout?.inline }}
              value={day.text}
              onChange={(e) => onInput(e.target.value)}
              placeholder="この日のことを。"
              readOnly={day.conflict !== null}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-label={`${kanjiMonthDay(date)}の文章`}
            />
          ) : !day.loaded ? null : empty ? (
            <button type="button" className="leaf__blank" onClick={startEditing}>
              {isToday ? "今日のことを、ここに。" : "この日のことを、ここに。"}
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
          <div className="segmented" role="group" aria-label="文字の向き">
            <button type="button" aria-pressed={!vertical} onClick={() => day.setDirection("horizontal")}>
              横
            </button>
            <button type="button" aria-pressed={vertical} onClick={() => day.setDirection("vertical")}>
              縦
            </button>
          </div>
          <div className="leaf__meta">
            <span className="leaf__count">
              {chars.toLocaleString()}
              <span className="faint">字</span>
            </span>
            <span className={`leaf__status ${day.status === "saving" || day.status === "local" ? "is-pending" : ""}`} aria-live="polite">
              {day.notice ?? STATUS_LABEL[day.status]}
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
              {dayOfYear(date)}
              <span className="faint"> ／ {daysOfYear(y)}</span>
            </span>
            {pages > 1 && <span className="faint">（{page + 1}／{pages}）</span>}
            {!empty && day.loaded && (
              <button
                type="button"
                className={`visibility ${day.visibility === "public" ? "is-public" : ""}`}
                onClick={() => (day.visibility === "public" ? day.setVisibility("private") : setAskPublic(true))}
                aria-pressed={day.visibility === "public"}
              >
                <span className="visibility__dot" aria-hidden />
                {day.visibility === "public" ? "公開" : "非公開"}
              </button>
            )}
          </div>
        </footer>
      )}

      {askPublic && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="pub-title" onClick={() => setAskPublic(false)}>
          <div className="sheet fade-in" onClick={(e) => e.stopPropagation()}>
            <h2 id="pub-title" className="sheet__title">
              この頁を公開しますか
            </h2>
            <p className="muted small">
              {monthDay(date)}の頁を、ほかの人も「読む」から読めるようになります。いつでも非公開に戻せます。
            </p>
            <div className="sheet__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  day.setVisibility("public");
                  setAskPublic(false);
                }}
              >
                公開する
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setAskPublic(false)}>
                やめる
              </button>
            </div>
          </div>
        </div>
      )}

      {day.conflict && (
        <div className="sheet-overlay" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
          <div className="sheet fade-in">
            <h2 id="conflict-title" className="sheet__title">
              この日の頁が二つあります
            </h2>
            <p className="muted small">別の端末でも、この日の頁が書かれています。どちらを残しますか。</p>
            <div className="sheet__compare">
              {(["mine", "theirs"] as const).map((k) => {
                const side = day.conflict![k];
                return (
                  <section key={k}>
                    <h3 className="sheet__label">{side.label}</h3>
                    <p className="sheet__excerpt">{excerpt(side.text)}</p>
                    <button type="button" className="text-btn" onClick={() => day.resolve(k)}>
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
