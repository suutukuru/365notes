"use client";

import { useRef, useState } from "react";

/** 切り替えた直後だけ、次の画面のつまみを、離したところから滑らせる（画面ごと入れ替わるので、ここに覚えておく） */
let slid: { at: number; from: number } | null = null;

/**
 * 書く｜読む。二つの画面で同じ場所に置く。どこをさわっても、もう片方へ切り替わる。つまみを横にすべらせてもよい。
 * 指に付いてくる動きは、画面を描き直さずに --at（0＝書く、1＝読む）だけを書き換える
 */
export function ModeSwitch({ mode, onPick }: { mode: "write" | "read"; onPick: () => void }) {
  const home = mode === "read" ? 1 : 0;
  const ref = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ id: number; x: number; t: number; at: number } | null>(null);
  /** 指がすべった。このあとに来る click は、さわっただけとは数えない */
  const moved = useRef(false);
  const [from] = useState(() => (slid && Date.now() - slid.at < 1500 ? slid.from : null));

  const place = (at: number) => ref.current?.style.setProperty("--at", String(at));
  const pick = (at: number) => {
    slid = { at: Date.now(), from: at };
    onPick();
  };
  const settle = () => {
    ref.current?.removeAttribute("data-drag");
    place(home);
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !moved.current) return;
    const went = Math.abs(d.at - home);
    // 半分近くまで動かしたか、短くはじいたら切り替える。足りなければ元の位置へ
    if (went > 0.4 || (went > 0.15 && Date.now() - d.t < 250)) pick(d.at);
    settle();
  };

  return (
    <button
      ref={ref}
      type="button"
      className={`modeswitch${from === null ? "" : " is-sliding"}`}
      style={{ "--at": home, "--from": from ?? home } as React.CSSProperties}
      aria-label={mode === "write" ? "いまは書く画面。読む画面に切り替える" : "いまは読む画面。書く画面に切り替える"}
      // 押したときに入力欄からフォーカスを奪わない（帯が動いて、押しそこねるため）
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        if (!e.isPrimary || e.button) return;
        moved.current = false;
        drag.current = { id: e.pointerId, x: e.clientX, t: Date.now(), at: home };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x;
        if (!moved.current && Math.abs(dx) < 6) return;
        moved.current = true;
        e.currentTarget.setAttribute("data-drag", "");
        d.at = Math.min(1, Math.max(0, home + dx / (e.currentTarget.clientWidth / 2)));
        place(d.at);
      }}
      // 指のときは touchend で切り替える（iOS は、ここからでないとキーボードを出せないことがある）
      onPointerUp={(e) => e.pointerType !== "touch" && end()}
      onTouchEnd={end}
      onPointerCancel={() => {
        drag.current = null;
        settle();
      }}
      onClick={(e) => {
        // キーボードから押したとき（detail が 0）は、いつも切り替える
        if (moved.current && e.detail) return;
        pick(home);
      }}
    >
      <i aria-hidden />
      <span>書く</span>
      <span>読む</span>
    </button>
  );
}
