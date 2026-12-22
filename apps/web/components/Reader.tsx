"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CONFIG, type Direction } from "@/lib/config";
import { pageOfOffset, paginate } from "@/lib/paginate";

/**
 * 読書画面：1画面1ページ。実測でページを分け、縦書きは右から左へ（和書と同じ）めくる。
 * 本文を読み終えてさらにめくると onEdge を呼ぶ（次の日へ）。続きがまだない日は、最後に奥付（colophon）を置く。
 */
export function Reader({
  content,
  direction,
  heading,
  colophon,
  topBar,
  enter = "first",
  onEdge,
  folio,
}: {
  content: string;
  direction: Direction;
  /** 1ページ目の見出し（日番号など） */
  heading: React.ReactNode;
  /** 奥付。null なら置かない */
  colophon: React.ReactNode | null;
  topBar?: React.ReactNode;
  /** 前の日へ戻ってきたときは最後の頁から */
  enter?: "first" | "last";
  onEdge?: (delta: 1 | -1) => void;
  folio?: React.ReactNode;
}) {
  const vertical = direction === "vertical";
  const stageRef = useRef<HTMLDivElement>(null);
  const measurerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{
    breaks: number[];
    inline: number;
    block: number;
    firstLines: number;
    lineHeight: number;
  } | null>(null);
  const [page, setPage] = useState(0);
  const [turn, setTurn] = useState<"next" | "prev" | null>(null);
  const anchorRef = useRef(0); // 読んでいる位置（文字オフセット）。画面回転でも保つ

  const HEADING_LINES = 4;

  const measure = useCallback(() => {
    const stage = stageRef.current;
    const measurer = measurerRef.current;
    if (!stage || !measurer) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w === 0 || h === 0) return;
    // 1行の長さは読みやすさの上限で止める（横書き約34字、縦書き約38字）
    const fontPx = parseFloat(getComputedStyle(measurer).fontSize) || 17;
    const inline = vertical ? Math.min(h, fontPx * 1.04 * 38) : Math.min(w, fontPx * 1.04 * 34);
    const block = vertical ? w : h;
    const r = paginate({
      text: content,
      direction,
      inlineSize: Math.floor(inline),
      blockSize: block,
      firstPageReservedLines: HEADING_LINES,
      measurer,
    });
    setLayout({
      breaks: r.breaks,
      inline: Math.floor(inline),
      block: r.linesPerPage * r.lineHeight,
      firstLines: r.firstPageLines,
      lineHeight: r.lineHeight,
    });
    setPage((p) => (p === 0 && anchorRef.current === 0 ? 0 : pageOfOffset(r.breaks, anchorRef.current)));
  }, [content, direction, vertical]);

  useLayoutEffect(() => {
    let cancelled = false;
    // 書体が読み込まれてから測る（読み込み前の代替書体で測るとずれる）
    document.fonts.ready.then(() => !cancelled && measure());
    const ro = new ResizeObserver(() => measure());
    if (stageRef.current) ro.observe(stageRef.current);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [measure]);

  const textPages = layout ? layout.breaks.length - 1 : 0;
  const total = textPages + (colophon ? 1 : 0);
  const isColophon = !!colophon && !!layout && page >= textPages;
  const entered = useRef(false);
  useLayoutEffect(() => {
    if (!layout || entered.current) return;
    entered.current = true;
    if (enter === "last") {
      setPage(textPages - 1);
      anchorRef.current = layout.breaks[textPages - 1] ?? 0;
    }
  }, [layout, enter, textPages]);

  const go = useCallback(
    (delta: 1 | -1) => {
      if (!layout) return;
      const n = page + delta;
      if (n < 0 || n >= total) return onEdge?.(delta);
      setTurn(delta > 0 ? "next" : "prev");
      anchorRef.current = layout.breaks[Math.min(n, layout.breaks.length - 1)] ?? 0;
      setPage(n);
    },
    [total, layout, page, onEdge],
  );

  // キーボード：縦書きは ← が次、横書きは → が次
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(vertical ? 1 : -1);
      else if (e.key === "ArrowRight") go(vertical ? -1 : 1);
      else if (e.key === " " || e.key === "PageDown") go(1);
      else if (e.key === "PageUp") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, vertical]);

  // スワイプとタップ。縦書きは指を左→右へ払うと次（紙の和書と同じ向き）
  const pointer = useRef<{ x: number; y: number; t: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = pointer.current;
    pointer.current = null;
    if (!s) return;
    if ((e.target as HTMLElement).closest("a,button")) return;
    if (window.getSelection()?.toString()) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const forward = vertical ? dx > 0 : dx < 0;
      go(forward ? 1 : -1);
      return;
    }
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - s.t < 400) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      if (x < 0.3) go(vertical ? 1 : -1);
      else if (x > 0.7) go(vertical ? -1 : 1);
    }
  };

  const pageText = useMemo(() => {
    if (!layout || isColophon) return "";
    return content.slice(layout.breaks[page], layout.breaks[page + 1]);
  }, [layout, page, content, isColophon]);

  return (
    <div className={`reader ${vertical ? "reader--vertical" : "reader--horizontal"}`}>
      {topBar && <div className="reader__top">{topBar}</div>}
      <div
        className="reader__stage"
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        {/* 測定用（不可視） */}
        <div ref={measurerRef} className={`prose ${vertical ? "prose--vertical" : ""} reader__measurer`} aria-hidden />

        {layout && (
          <div
            key={page}
            className={`reader__page ${turn ? `turn-${turn}` : ""}`}
            style={{ "--turn-ms": `${CONFIG.pageTurnMs}ms` } as React.CSSProperties}
          >
            {isColophon ? (
              <div className="reader__colophon">{colophon}</div>
            ) : (
              <div
                className="reader__sheet"
                style={
                  vertical
                    ? { height: layout.inline, width: layout.block }
                    : { width: layout.inline, height: layout.block }
                }
              >
                {page === 0 && (
                  <header
                    className="reader__heading"
                    style={vertical ? { width: (layout.block / layout.lineHeight - layout.firstLines) * layout.lineHeight } : { height: (layout.block / layout.lineHeight - layout.firstLines) * layout.lineHeight }}
                  >
                    {heading}
                  </header>
                )}
                <div
                  className={`prose ${vertical ? "prose--vertical" : ""}`}
                  style={vertical ? { height: layout.inline } : { width: layout.inline }}
                >
                  {pageText}
                </div>
              </div>
            )}
          </div>
        )}
        {!layout && <div className="loading">頁を整えています</div>}
      </div>
      <div className="reader__foot" aria-live="polite">
        <span className="reader__folio">
          {folio}
          {textPages > 1 && !isColophon && (
            <span className="faint">
              （{page + 1}／{textPages}）
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
