"use client";

/** 真ん中をさわって帯を隠すのは、指で使う端末だけ。画面の広いパソコンでは、まちがって押して消えるほうが困る */
export const canHideBars = () => !window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** 帯を隠しているあいだ、いつも見えている戻し口 */
export function ShowBars({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="show-bars" onClick={onClick}>
      ボタンを出す
    </button>
  );
}
