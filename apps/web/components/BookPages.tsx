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
          <p key={r.start} className={r.scene ? "is-scene" : r.headline ? "is-headline" : r.indent ? "is-indent" : undefined} data-break={r.pageBreak || undefined} data-head={r.headline || undefined}>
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
          <p key={r.start} data-break={r.pageBreak || undefined}>
            <span data-s={r.start}>{"\u00a0"}</span>
          </p>
        ),
      )}
    </>
  );
});

const never = () => false;

type Turn = { dir: 1 | -1; to: number | "edge" };

/** 端からめくった先（次の日・前の日）の頁。めくっている間から中身を見せる */
export interface Peek {
  text: string;
  heading: ReactNode | null;
  folio: string;
  blank?: ReactNode;
}

export type Enter = "first" | "last" | number | { rate: number };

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
  /** はじめに開く頁。数なら、その文字のある頁。rate なら、全体のそのあたり（0〜1） */
  enter?: Enter;
  /** 文がまだないときに、紙の上に出すもの */
  blank?: ReactNode;
  /** めくった先の頁。まだ分からなければ null（白い紙を見せる） */
  peek?: (dir: 1 | -1) => Peek | null;
  /** めくった先として、別の本の中に出しているとき：その版面。さわっても動かない */
  fixed?: Geometry;
  /** 端からさらにめくれるか・めくったとき。false を返すと元の頁に戻す */
  canEdge: (dir: 1 | -1) => boolean;
  onEdge: (dir: 1 | -1) => boolean | Promise<boolean>;
  /** 真ん中をさわったとき */
  onTap?: () => void;
  /** at：開いている頁の、はじめの文字の位置 */
  onPage?: (page: number, pages: number, at: number) => void;
  /** 頁を一枚めくったとき（バーで飛んだときは呼ばない） */
  onTurn?: () => void;
  /** バーから、めくらずに頁を替える。at なら、その文字のある頁 */
  seekRef?: React.MutableRefObject<((to: number | { at: number }) => void) | null>;
  /** 外の矢印ボタンから、めくる操作を呼ぶため */
  turnRef?: React.MutableRefObject<((dir: 1 | -1) => void) | null>;
  /** いま開いている頁の終わりの、文字の位置を尋ねる */
  endRef?: React.MutableRefObject<(() => { end: number; turned: boolean }) | null>;
}

export function BookPages({ text, direction, rules, heading, tail = null, title, folio, blank, peek, fixed, enter = "first", canEdge, onEdge, onTap, onPage, onTurn, seekRef, turnRef, endRef }: BookPagesProps) {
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
  const g = useMemo(() => fixed ?? geometry(stage.w, stage.h, view, direction), [fixed, stage, view, direction]);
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
  /** 開いてから、頁をめくったか */
  const turned = useRef(false);
  const measure = useCallback(() => {
    const flow = measurerRef.current;
    if (!flow || !g) return;
    const cap = g.lines;
    const ps = [...flow.children] as HTMLElement[];
    const size = flow.getBoundingClientRect();
    const total = rows.length ? Math.round((vertical ? size.width : size.height) / g.lh) : 0;
    const stops = ps.filter((p) => p.dataset.break).map((p) => lineAt(p.getBoundingClientRect()));
    // 見出しだけが頁の終わりに残らないよう、次の行と同じ頁に置く
    const keeps = ps.flatMap((p, i) => (p.dataset.head && ps[i + 1] && !ps[i + 1]!.dataset.break ? [[lineAt(p.getBoundingClientRect()), lineAt(ps[i + 1]!.getBoundingClientRect())] as const] : []));
    const out: [number, number][] = [];
    let from = 0;
    let room = cap - (hasHeading ? headLinesOf(g) : 0);
    for (const stop of [...stops, total]) {
      while (stop - from > room) {
        const cut = from + room;
        const held = keeps.find(([a, b]) => a > from && a < cut && cut <= b);
        out.push([from, held ? held[0] : cut]);
        from = held ? held[0] : cut;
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
      const near = typeof enter === "object" ? Math.round(enter.rate * last) : enter === "last" ? last : null;
      if (near !== null) anchor.current = offsetAtLine(out[near]![0]);
      setPage(near !== null ? near : typeof enter === "number" ? pageOf(enter) : 0);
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
  // 頁とバーの位置がずれて見えないよう、画面に出る前に知らせる
  useLayoutEffect(() => {
    if (pages) onPage?.(Math.min(at, textPages - 1), textPages, onTail.current ? text.length : (anchor.current ?? 0));
  }, [onPage, at, textPages, pages, text]);

  // ------------------------------------------------------------ めくる
  const busy = useRef(false);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const setP = (p: number) => stageRef.current?.style.setProperty("--p", String(p));

  const settle = (t: Turn) => {
    busy.current = false;
    onTurn?.();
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
    turned.current = true;
    onTail.current = to >= textPages;
    anchor.current = pages && to < pages.length ? offsetAtLine(pages[to]![0]) : null;
    flushSync(() => {
      setPage(to);
      setTurn(null);
    });
  };

  /** バーで動かしているあいだは、同じ紙のまま中身だけずらす（頁ごとに作り直すと、長い文で指に遅れる） */
  const slid = useRef(0);
  useEffect(() => {
    if (!seekRef) return;
    seekRef.current = (target) => {
      if (busy.current || !pages) return;
      const line = typeof target === "number" ? 0 : lineOfOffset(target.at);
      const to = typeof target === "number" ? Math.min(target, textPages - 1) : Math.max(0, pages.findIndex(([a, b]) => line >= a && line < b));
      if (to === at) return;
      slid.current += to - at;
      turned.current = true;
      onTail.current = false;
      anchor.current = offsetAtLine(pages[to]![0]);
      setPage(to);
    };
    return () => {
      seekRef.current = null;
    };
  });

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

  useEffect(() => {
    if (endRef) endRef.current = () => ({ end: pages && at < textPages - 1 ? offsetAtLine(pages[at]![1]) : text.length, turned: turned.current });
  });

  // キーボード：縦書きは ← が次、横書きは → が次
  useEffect(() => {
    if (fixed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[role=dialog]")) return;
      const d = e.key === "ArrowLeft" ? (vertical ? 1 : -1) : e.key === "ArrowRight" ? (vertical ? -1 : 1) : e.key === "PageDown" ? 1 : e.key === "PageUp" ? -1 : 0;
      if (d) goRef.current(d as 1 | -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [vertical, fixed]);

  // ホイール：下へ回すと次、上へ回すと前。一度の動きで一頁（トラックパッドは、離したあとも流れ続けるので、おさまるまで次をめくらない）
  useEffect(() => {
    const area = stageRef.current?.closest<HTMLElement>(".book, .reader");
    if (fixed || !area) return;
    let sum = 0;
    let last = { at: 0, by: 0 };
    let flowing = false;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || (e.target as HTMLElement).closest("[role=dialog]")) return;
      e.preventDefault();
      const side = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      const by = (side ? (vertical ? -e.deltaX : e.deltaX) : e.deltaY) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
      const rest = e.timeStamp - last.at > 160;
      // 歯のあるホイールは、いつも同じ大きさで届く
      const notch = Math.abs(by) >= 50 && (rest || by === last.by);
      last = { at: e.timeStamp, by };
      if (rest || notch) flowing = false;
      if (rest || Math.sign(by) !== Math.sign(sum)) sum = 0;
      if (busy.current || flowing) return;
      sum += by;
      if (Math.abs(sum) < 40) return;
      goRef.current(sum > 0 ? 1 : -1);
      sum = 0;
      flowing = true;
    };
    area.addEventListener("wheel", onWheel, { passive: false });
    return () => area.removeEventListener("wheel", onWheel);
  }, [vertical, fixed]);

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
    const edge = 0.3;
    if (x < edge) go(vertical ? 1 : -1);
    else if (x > 1 - edge) go(vertical ? -1 : 1);
    else onTap?.();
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

  const other = turn && turn.to !== "edge" ? turn.to : null;
  /** 端の頁を開いているあいだに、めくった先を組んでおく（めくりはじめに引っかからないように） */
  const edges = fixed || !g || !pages ? [] : ([1, -1] as const).filter((d) => (d > 0 ? at === count - 1 : at === 0) && canEdge(d));
  return (
    <div
      ref={stageRef}
      className={`stage ${fixed ? "is-inner" : ""} ${vertical ? "is-v" : "is-h"} turn--${fixed ? "none" : view.turn} ${turn ? (turn.dir > 0 ? "to-next" : "to-prev") : ""}`}
      style={typeVars(view, g)}
      {...(fixed ? {} : { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClick })}
    >
      {g && (
        <div className="stage__book" style={{ width: g.paperW, height: g.paperH }}>
          <div key={at - slid.current} className={`layer ${turn ? "is-from" : ""}`}>
            {sheet(at)}
            {!text.trim() && blank}
          </div>
          {other !== null && (
            <div key={other - slid.current} className="layer is-to" aria-hidden>
              {sheet(other)}
            </div>
          )}
          {edges.map((d) => {
            const turning = turn?.to === "edge" && turn.dir === d;
            const p = peek?.(d);
            return (
              (p || turning) && (
                <div key={`edge${d}`} className={`layer ${turning ? "is-to" : "is-waiting"}`} aria-hidden inert>
                  {p ? <BookPages {...p} fixed={g} direction={direction} rules={rules} title={title} enter={d > 0 ? "first" : "last"} canEdge={never} onEdge={never} /> : sheet("blank")}
                </div>
              )
            );
          })}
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
