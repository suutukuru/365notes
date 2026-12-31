"use client";

import { useMemo, useRef, useState } from "react";
import type { TocPart } from "@/lib/api";
import { excerptText } from "@/lib/typeset";

/** 一頁のおよその字数。まだ開いていない日の頁数を見積もるのに使い、長い文を開くたびに実際の値へ寄せる */
let perPage = 450;
/** 指を離した時刻。離したところに「元の頁へ」が出るので、同じ指の動きで続けて届く click は受けない */
let endedAt = 0;

interface Props {
  /** 目次。まだ届いていなければ null（行き先が決まらないので、動かせない） */
  parts: TocPart[] | null;
  dated: number;
  /** いま開いているところ */
  day: number;
  page: number;
  pages: number;
  vertical: boolean;
  /** 動かしはじめ */
  onStart: () => void;
  /** 開いている文の中を動かしているあいだ */
  onSeek: (page: number) => void;
  /** 指を離した。far：遠くへ動いた（元の頁へ戻る口を出す） */
  onEnd: (far: boolean) => void;
  /** 開いている文の外で指を離した。rate：その文の中のどのあたりか（0〜1） */
  onJump: (day: number, rate: number) => Promise<unknown>;
  /** 飛ぶ前の頁へ戻る。なければ出さない */
  onReturn: (() => void) | null;
}

/**
 * 本ぜんたいの、どのあたりを開いているかを示すバー。さわったところへ飛び、すべらせると続けて動く。
 * 縦書きの本は、めくる向きに合わせて右がはじめ。開いている文の中はその場で頁が変わり、ほかの日は指を離したときに開く。
 * 高さはいつも同じ（変わると、上の本の大きさまで変わってしまう）
 */
export function SeekBar({ parts: given, dated, day, page, pages, vertical, onStart, onSeek, onEnd, onJump, onReturn }: Props) {
  const line = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const hold = useRef<{ id: number; from: number; to: number } | null>(null);
  const turn = useRef(0);

  /** 動かしているあいだに目次が新しくなっても、指の下の行き先は変えない */
  const kept = useRef(given);
  if (!hold.current) kept.current = given;
  const known = kept.current;
  const { list, total } = useMemo(() => {
    const parts = known ?? [];
    const here = parts.find((p) => p.day === day);
    if (here && pages > 2) perPage = here.char_count / pages;
    // 書いたばかり・白い頁は、目次にまだない
    const all = here ? parts : [...parts, { day, char_count: 0, opening: "", headings: [] }].sort((a, b) => a.day - b.day);
    let at = 0;
    const list = all.map((p) => {
      const n = p.day === day ? pages : Math.max(1, Math.ceil(p.char_count / Math.max(50, perPage)));
      const item = { ...p, from: at, n };
      at += n;
      return item;
    });
    return { list, total: at };
  }, [known, day, pages]);
  const can = !!known && total > 1;
  const find = (i: number) => list.filter((p) => p.from <= i).pop()!;
  const now = list.find((p) => p.day === day)!.from + page;
  const shown = Math.min(drag ?? now, total - 1);
  const rate = total > 1 ? shown / (total - 1) : 0;

  const move = (to: number) => {
    const h = hold.current;
    if (!h || h.to === to) return;
    h.to = to;
    setDrag(to);
    const p = find(to);
    if (p.day === day) onSeek(to - p.from);
  };
  const end = async () => {
    const h = hold.current;
    hold.current = null;
    if (!h) return;
    endedAt = performance.now();
    const p = find(h.to);
    const mine = ++turn.current;
    onEnd(p.day !== day || Math.abs(h.to - h.from) > 1);
    if (p.day !== day) await onJump(p.day, p.n > 1 ? (h.to - p.from) / (p.n - 1) : 0);
    if (mine === turn.current && !hold.current) setDrag(null);
  };
  const start = (id: number) => {
    hold.current = { id, from: now, to: now };
    onStart();
  };
  const pointed = (e: React.PointerEvent) => {
    const r = line.current!.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    return Math.round((vertical ? 1 - x : x) * (total - 1));
  };

  const p = find(shown);
  const chars = p.char_count * ((shown - p.from + 0.5) / p.n);
  const head = p.headings.filter((h) => h.at <= Math.max(chars, 1)).pop()?.text;
  const name = [dated ? `第${p.day}日` : "", excerptText(head ?? (list.length > 1 ? p.opening : "")).trim().split("\n")[0]].filter(Boolean).join("　");
  const place = list.length === 1 ? `${shown + 1}／${total}ページ` : `全体の${Math.round(rate * 100)}%`;

  return (
    <div className="seek">
      <div
        className="seek__hit"
        role="slider"
        tabIndex={can ? 0 : -1}
        aria-label="本の中の位置"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={shown + 1}
        aria-valuetext={[name, place].filter(Boolean).join("、")}
        aria-disabled={!can}
        onPointerDown={(e) => {
          if (!can || !e.isPrimary || hold.current || (e.pointerType === "mouse" && e.button !== 0)) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start(e.pointerId);
          setDrag(now);
          move(pointed(e));
        }}
        onPointerMove={(e) => hold.current?.id === e.pointerId && move(pointed(e))}
        onPointerUp={(e) => hold.current?.id === e.pointerId && void end()}
        onPointerCancel={(e) => hold.current?.id === e.pointerId && void end()}
        // 左右の矢印は、画面のほうで一頁ずつめくる
        onKeyDown={(e) => {
          if ((e.key !== "Home" && e.key !== "End") || !can || hold.current) return;
          e.preventDefault();
          start(-1);
          move(e.key === "Home" ? 0 : total - 1);
          void end();
        }}
      >
        <div ref={line} className="seek__line">
          {can && (
            <>
              <span className="seek__done" style={{ width: `${rate * 100}%`, [vertical ? "right" : "left"]: 0 }} />
              <span className={`seek__knob ${drag !== null ? "is-held" : ""}`} style={{ left: `${(vertical ? 1 - rate : rate) * 100}%` }} />
            </>
          )}
        </div>
      </div>
      {onReturn && drag === null && (
        <button type="button" className="seek__return" onClick={() => performance.now() - endedAt > 400 && onReturn()}>
          元のページへ
        </button>
      )}
      {drag !== null && (
        <div className="seek__tip" aria-hidden>
          {name && <span className="seek__name">{name}</span>}
          <span>{place}</span>
        </div>
      )}
    </div>
  );
}
