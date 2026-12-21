/**
 * 暫定値（docs/DESIGN.md §8）。仕様が確定したらここだけを変える。
 */
export const CONFIG = {
  /** #1 文字数上限（API 側と合わせる） */
  maxEntryChars: 20_000,
  /** 入力が止まってから下書きをサーバへ送るまで */
  draftDebounceMs: 1500,
  /** 入力中に周囲の UI を薄くし、止まってから戻すまで */
  focusFadeMs: 1400,
  /** #7 ページ送りのアニメーション時間 */
  pageTurnMs: 320,
} as const;

export type Direction = "vertical" | "horizontal";
export type Visibility = "public" | "private";
