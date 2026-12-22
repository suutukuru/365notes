"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Direction } from "@/lib/config";
import { toRows, type Row, type Rules } from "@/lib/typeset";
import { geometry, typeVars, useView, type Geometry, type ViewSettings } from "@/lib/view";

/**
 * 本の頁。読む画面と自分の本で同じものを使う。
 *
 * 組み方：段落ごとに <p> にして一度だけ流し込み、行の数を測って「何行目から何行目までが一頁か」を決める。
 * 頁は、同じ流し込みを行単位でずらして窓から見せる（行の送りは一定なので、行の途中で切れることはない）。
 * 禁則・両端揃え・字下げはブラウザの組版に任せる。
 *
 * めくり方：--p（0〜1）を指の動きか時間で進めるだけで、見た目は CSS が決める。
 */

/** 何行ぶんを頁の頭（第N日・日付）に使うか */
const headLinesOf = (g: Geometry) => (g.lines >= 14 ? 4 : 3);

/** 本文の流し込み。前後の頁にも同じものを使うので、組み立ては一度だけ */
const Flow = memo(function Flow({ rows }: { rows: Row[] }) {
  return (
    <>
      {rows.map((r) =>
        r.segs.length ? (
          <p key={r.start} className={r.indent ? "is-indent" : undefined} data-break={r.pageBreak || undefined}>
            {r.segs.map((s) =>
              s.kind === "ruby" || s.kind === "dots" ? (
                <span key={s.start} className={s.kind}>
                  <span data-s={s.start}>{s.text}</span>
                  <span className={`rt ${s.ruby!.length > s.text.length * 2 ? "is-long" : ""}`} aria-hidden={s.kind === "dots" || undefined}>
                    {Array.from(s.ruby!).map((c, i) => (
                      <span key={i}>{c}</span>
                    ))}
                  </span>
                </span>
              ) : (
                <span key={s.start} data-s={s.start} className={s.kind}>
                  {s.text}
                </span>
              ),
            )}
          </p>
        ) : (
          <p key={r.start}>
            <span data-s={r.start}>{"\u00a0"}</span>
          </p>
        ),
      )}
    </>
  );
});

type Turn = { dir: 1 | -1; to: number | "edge" };

export interface BookPagesProps {
  text: string;
  direction: Direction;
  rules: Rules;
  /** はじめの頁の頭に刷るもの。null なら刷らない */
  heading: ReactNode | null;
  /** 本文のあとに置く頁（読み終わり）。null なら置かない */
  tail?: ReactNode | null;
  /** 柱（頁の上に小さく刷る題） */
  title: string;
  folio: string;
  /** はじめに開く頁。数なら、その文字のある頁 */
  enter?: "first" | "last" | number;
  /** 端からさらにめくれるか・めくったとき。false を返すと元の頁に戻す */
  canEdge: (dir: 1 | -1) => boolean;
  onEdge: (dir: 1 | -1) => boolean | Promise<boolean>;
  /** 真ん中をさわったとき。さわった文字の位置（文のないところなら、その頁の終わり）を渡す */
  onTap?: (offset: number) => void;
  onPage?: (page: number, pages: number) => void;
  /** 外の矢印ボタンから、めくる操作を呼ぶため */
  turnRef?: React.MutableRefObject<((dir: 1 | -1) => void) | null>;
}

export function BookPages({ text, direction, rules, heading, tail = null, title, folio, enter = "first", canEdge, onEdge, onTap, onPage, turnRef }: BookPagesProps) {
  const view = useView();
  const vertical = direction === "vertical";
  const stageRef = useRef<HTMLDivElement>(null);
  const measurerRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [pages, setPages] = useState<[number, number][] | null>(null);
  const [page, setPage] = useState(0);
  const [turn, setTurn] = useState<Turn | null>(null);
  const { indent, blankLines } = rules;
  const rows = useMemo(() => toRows(text, { indent, blankLines }), [text, indent, blankLines]);
  const g = useMemo(() => geometry(stage.w, stage.h, view, direction), [stage, view, direction]);
  const hasHeading = heading !== null;

  useLayoutEffect(() => {
    const el = stageRef.current!;
    const update = () => setStage((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ------------------------------------------------------------ 頁割り
  /** 流し込みの頭から数えて、その矩形が何行目にあるか */
  const lineAt = useCallback(
    (r: DOMRect) => {
      const box = measurerRef.current!.getBoundingClientRect();
      const d = vertical ? box.right - r.right : r.top - box.top;
      return Math.max(0, Math.floor((d + g!.lh * 0.3) / g!.lh));
    },
    [vertical, g],
  );
  const lineOfOffset = useCallback(
    (offset: number) => {
      const spans = measurerRef.current!.querySelectorAll<HTMLElement>("[data-s]");
      let hit: HTMLElement | null = null;
      for (const s of spans) {
        if (Number(s.dataset.s) <= offset) hit = s;
        else break;
      }
      const node = hit?.firstChild;
      if (!hit || !node) return 0;
      return lineAt(charRect(node, Math.min(offset - Number(hit.dataset.s), node.textContent!.length - 1)));
    },
    [lineAt],
  );

  /** その行から始まる文字の位置（二分探索） */
  const offsetAtLine = useCallback((line: number) => {
    for (const s of measurerRef.current!.querySelectorAll<HTMLElement>("[data-s]")) {
      const node = s.firstChild!;
      const len = node.textContent!.length;
      if (lineAt(charRect(node, len - 1)) < line) continue;
      let lo = 0;
      let hi = len - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (lineAt(charRect(node, mid)) >= line) hi = mid;
        else lo = mid + 1;
      }
      return Number(s.dataset.s) + lo;
    }
    return text.length;
  }, [lineAt, text]);

  /** 読んでいる位置（文字）。字の大きさや画面の向きが変わっても、同じところを開いておく */
  const anchor = useRef<number | null>(null);
  const entered = useRef(false);
  /** 読み終わりの頁を開いている（測り直しても、そこに留まる） */
  const onTail = useRef(false);
  const measure = useCallback(() => {
    const flow = measurerRef.current;
    if (!flow || !g) return;
    const cap = g.lines;
    const ps = [...flow.children] as HTMLElement[];
    const size = flow.getBoundingClientRect();
    const total = rows.length ? Math.round((vertical ? size.width : size.height) / g.lh) : 0;
    const stops = ps.filter((p) => p.dataset.break).map((p) => lineAt(p.getBoundingClientRect()));
    const out: [number, number][] = [];
    let from = 0;
    let room = cap - (hasHeading ? headLinesOf(g) : 0);
    for (const stop of [...stops, total]) {
      while (stop - from > room) {
        out.push([from, from + room]);
        from += room;
        room = cap;
      }
      if (stop > from) {
        out.push([from, stop]);
        from = stop;
        room = cap;
      }
    }
    if (!out.length) out.push([0, 0]);
    setPages(out);
    const pageOf = (offset: number) => {
      const line = lineOfOffset(offset);
      return Math.max(0, out.findIndex(([a, b]) => line >= a && line < b));
    };
    const last = out.length - 1;
    if (!entered.current) {
      entered.current = true;
      if (typeof enter === "number") anchor.current = enter;
      if (enter === "last") anchor.current = offsetAtLine(out[last]![0]);
      setPage(enter === "last" ? last : typeof enter === "number" ? pageOf(enter) : 0);
    } else if (onTail.current) setPage(out.length);
    else if (anchor.current !== null) setPage(pageOf(anchor.current));
    else setPage((p) => (p === 0 ? 0 : Math.min(p, last)));
    // enter は開いたときだけ見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, rows, vertical, hasHeading, lineAt, lineOfOffset, offsetAtLine]);

  useLayoutEffect(() => measure(), [measure, view.font]);
  useEffect(() => {
    // 字の形はあとから届く（使う字の分だけ読み込まれる）ので、届くたびに測り直す
    const again = () => measure();
    document.fonts.addEventListener("loadingdone", again);
    return () => document.fonts.removeEventListener("loadingdone", again);
  }, [measure]);

  const textPages = pages?.length ?? 1;
  const count = textPages + (tail ? 1 : 0);
  const at = Math.min(page, count - 1);
  useEffect(() => onPage?.(Math.min(at, textPages - 1), textPages), [onPage, at, textPages]);

  // ------------------------------------------------------------ めくる
  const busy = useRef(false);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const setP = (p: number) => stageRef.current?.style.setProperty("--p", String(p));

  const settle = (t: Turn) => {
    busy.current = false;
    if (t.to === "edge") {
      // 次の日へ。画面はめくり終わった白い頁のまま、中身が入れかわるのを待つ
      busy.current = true;
      void Promise.resolve(onEdge(t.dir)).then((ok) => {
        if (ok) return;
        busy.current = false;
        setTurn(null);
      });
      return;
    }
    const to = t.to;
    onTail.current = to >= textPages;
    anchor.current = pages && to < pages.length ? offsetAtLine(pages[to]![0]) : null;
    flushSync(() => {
      setPage(to);
      setTurn(null);
    });
  };

  const run = (from: number, to: number, ms: number, done: () => void) => {
    busy.current = true;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
      setP(from + (to - from) * (from > 0.02 ? 1 - (1 - t) ** 2 : e));
      if (t < 1) raf.current = requestAnimationFrame(tick);
      else done();
    };
    raf.current = requestAnimationFrame(tick);
  };

  const plan = (dir: 1 | -1): Turn | null => {
    const n = at + dir;
    if (n >= 0 && n < count) return { dir, to: n };
    return canEdge(dir) ? { dir, to: "edge" } : null;
  };
  const still = () => view.turn === "none" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const go = (dir: 1 | -1) => {
    if (busy.current || !pages) return;
    const t = plan(dir);
    if (!t) return;
    if (still()) return settle(t);
    setP(0);
    flushSync(() => setTurn(t));
    run(0, 1, view.turn === "curl" ? 460 : view.turn === "slide" ? 300 : 240, () => settle(t));
  };
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    if (!turnRef) return;
    turnRef.current = (d) => goRef.current(d);
    return () => {
      turnRef.current = null;
    };
  }, [turnRef]);

  // キーボード：縦書きは ← が次、横書きは → が次
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[role=dialog]")) return;
      const d = e.key === "ArrowLeft" ? (vertical ? 1 : -1) : e.key === "ArrowRight" ? (vertical ? -1 : 1) : e.key === "PageDown" ? 1 : e.key === "PageUp" ? -1 : 0;
      if (d) goRef.current(d as 1 | -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [vertical]);

  // 指：動かした分だけめくれ、離したところで決まる。縦書きは左→右へ払うと次（紙の本と同じ）
  const drag = useRef<{ id: number; x: number; y: number; t: number; turn: Turn | null; moved: boolean } | null>(null);
  /** 指を離したところ。操作は続く click で行う（離した時点で画面を替えると、遅れて届く click が別のものに当たり、カーソルがずれる） */
  const tap = useRef<{ x: number; y: number } | null>(null);
  const dirOf = (dx: number): 1 | -1 => (dx > 0 === vertical ? 1 : -1);
  const onPointerDown = (e: React.PointerEvent) => {
    tap.current = null;
    if (!e.isPrimary || busy.current || !pages || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), turn: null, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (!still()) {
        d.turn = plan(dirOf(dx));
        if (d.turn) {
          setP(0);
          flushSync(() => setTurn(d.turn));
        }
      }
    }
    if (d.turn) setP(dirOf(dx) === d.turn.dir ? Math.min(1, Math.abs(dx) / stage.w) : 0);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const ms = performance.now() - d.t;
    if (d.moved) {
      const t = d.turn;
      if (!t) {
        if (still() && Math.abs(dx) > 40) go(dirOf(dx));
        return;
      }
      const p = dirOf(dx) === t.dir ? Math.min(1, Math.abs(dx) / stage.w) : 0;
      if (p > 0.25 || (p > 0.04 && Math.abs(dx) / ms > 0.4)) run(p, 1, Math.max(140, 380 * (1 - p)), () => settle(t));
      else
        run(p, 0, 180, () => {
          busy.current = false;
          setTurn(null);
        });
      return;
    }
    if (Math.abs(dx) > 9 || Math.abs(e.clientY - d.y) > 9 || ms > 500) return;
    tap.current = { x: e.clientX, y: e.clientY };
  };
  const onClick = (e: React.MouseEvent) => {
    const t = tap.current;
    tap.current = null;
    if (!t || busy.current || (e.target as HTMLElement).closest("a,button")) return;
    // 端をさわるとめくる。真ん中は、書く・道具を隠すなど
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (t.x - rect.left) / rect.width;
    const edge = onTap ? 0.17 : 0.3;
    if (x < edge) go(vertical ? 1 : -1);
    else if (x > 1 - edge) go(vertical ? -1 : 1);
    else if (at >= textPages) onTap?.(text.length);
    else if (onTap) onTap(charAtPoint(e.currentTarget as HTMLElement, t.x, t.y, vertical, g!.lh) ?? offsetAtLine(pages![at]![1]));
  };
  const onPointerCancel = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.turn) setTurn(null);
  };

  // ------------------------------------------------------------ 一頁
  const content = useMemo(() => <Flow rows={rows} />, [rows]);
  const sheet = (i: number | "blank") => {
    if (!g) return null;
    const isTail = i !== "blank" && i >= textPages;
    const lines = i !== "blank" && !isTail ? pages?.[i] : undefined;
    return (
      <Sheet g={g} view={view} title={i === "blank" || isTail ? "" : title} folio={i === "blank" || isTail ? "" : textPages > 1 ? `${folio}（${(i as number) + 1}／${textPages}）` : folio}>
        {isTail ? (
          <div className="sheet-tail">{tail}</div>
        ) : (
          <>
            {i === 0 && heading !== null && (
              <header className="sheet-head" style={{ blockSize: headLinesOf(g) * g.lh }}>
                {heading}
              </header>
            )}
            {lines && (
              <div className="sheet-window" style={{ blockSize: (lines[1] - lines[0]) * g.lh }}>
                <div className="flow" style={{ transform: vertical ? `translateX(${lines[0] * g.lh}px)` : `translateY(${-lines[0] * g.lh}px)` }}>
                  {content}
                </div>
              </div>
            )}
          </>
        )}
      </Sheet>
    );
  };

  const other = turn && (turn.to === "edge" ? "blank" : turn.to);
  return (
    <div
      ref={stageRef}
      className={`stage ${vertical ? "is-v" : "is-h"} turn--${view.turn} ${turn ? (turn.dir > 0 ? "to-next" : "to-prev") : ""}`}
      style={typeVars(view, g)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={onClick}
    >
      {g && (
        <div className="stage__book" style={{ width: g.paperW, height: g.paperH }}>
          <div key={at} className={`layer ${turn ? "is-from" : ""}`}>
            {sheet(at)}
          </div>
          {other !== null && (
            <div key={other} className="layer is-to" aria-hidden>
              {sheet(other)}
            </div>
          )}
          {turn && view.turn === "curl" && <div className="curl" aria-hidden />}
        </div>
      )}
      {g && (
        <div className="measurer" aria-hidden>
          <div ref={measurerRef} className="flow" style={{ inlineSize: g.chars * g.fs + 0.5 }}>
            {content}
          </div>
        </div>
      )}
    </div>
  );
}

/** 一枚の紙：柱・版面・ノンブル・のどの陰 */
export function Sheet({ g, view, title, folio, children }: { g: Geometry; view: ViewSettings; title: string; folio: string; children?: ReactNode }) {
  return (
    <div
      className="sheet-paper"
      style={{ "--top": `${g.top}px`, "--bottom": `${g.bottom}px`, "--side": `${g.side}px`, "--inline": `${g.chars * g.fs + 0.5}px`, "--block": `${g.lines * g.lh}px` } as CSSProperties}
    >
      {view.runningTitle && title && <span className="sheet-running">{title}</span>}
      <div className="sheet-type">{children}</div>
      {view.folio && folio && <span className="sheet-folio">{folio}</span>}
    </div>
  );
}

function charRect(node: Node, i: number): DOMRect {
  const r = document.createRange();
  r.setStart(node, Math.max(0, i));
  r.setEnd(node, Math.max(0, i) + 1);
  return r.getClientRects()[0] ?? r.getBoundingClientRect();
}

/** 画面のその点にいちばん近い文字の位置。行のない余白なら null */
function charAtPoint(root: HTMLElement, x: number, y: number, vertical: boolean, lh: number): number | null {
  // 行方向（一行の中）と、行の進む方向のずれ
  const gap = (a: number, b: number, v: number) => (v < a ? a - v : v > b ? v - b : 0);
  const score = (r: DOMRect) => {
    const inl = vertical ? gap(r.top, r.bottom, y) : gap(r.left, r.right, x);
    const blk = vertical ? gap(r.left, r.right, x) : gap(r.top, r.bottom, y);
    return blk > lh * 0.6 ? Infinity : (blk > lh * 0.3 ? 1e5 : 0) + inl;
  };
  let best: { s: number; el: HTMLElement } | null = null;
  const page = root.querySelector(".layer .sheet-window");
  if (!page) return null;
  for (const el of page.querySelectorAll<HTMLElement>("[data-s]")) {
    for (const r of el.getClientRects()) {
      const s = score(r);
      if (s < (best?.s ?? Infinity)) best = { s, el };
    }
  }
  if (!best) return null;
  const node = best.el.firstChild!;
  let at = 0;
  let min = Infinity;
  let after = false;
  for (let i = 0; i < node.textContent!.length; i++) {
    const r = charRect(node, i);
    const s = score(r);
    if (s < min) {
      min = s;
      at = i;
      after = vertical ? y > (r.top + r.bottom) / 2 : x > (r.left + r.right) / 2;
    }
  }
  const blank = node.textContent === "\u00a0";
  return Number(best.el.dataset.s) + (blank ? 0 : at + (after ? 1 : 0));
}
