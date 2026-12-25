/**
 * 暫定値（docs/DESIGN.md §8）。仕様が確定したらここだけを変える。
 */
export const CONFIG = {
  /** #1 文字数上限（API 側と合わせる） */
  maxEntryChars: 20_000,
  /** 日付と結びつけない作品の、回の数の上限（API 側と合わせる） */
  maxParts: 999,
  /** 続きを書くとき、いまの文がこの字数を超えていたら、次の白い頁へ（一つの文に入る上限に、書いている途中で当たらないように） */
  continueUpTo: 15_000,
  /** 入力が止まってから下書きをサーバへ送るまで */
  draftDebounceMs: 1500,
  /** 文庫本一冊のおよその字数（積み上がりの目安） */
  bookChars: 100_000,
  /** 一日のおよその字数（短い作品の目安） */
  dailyChars: 280,
  /** #7 ページ送りのアニメーション時間 */
  pageTurnMs: 320,
} as const;

export type Direction = "vertical" | "horizontal";
export type Visibility = "public" | "private";
