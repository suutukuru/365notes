/**
 * 暫定値（docs/DESIGN.md §8）。仕様が確定したらここだけを変える。
 */
export const CONFIG = {
  /** #1 文字数上限：暫定の安全弁 */
  maxEntryChars: 20_000,
  /** 結合文字の連続などで文字数上限をすり抜けられないよう、UTF-16 の長さにも上限を置く */
  maxEntryCodeUnits: 80_000,
  /** 同じ日の文章：1回に返す件数 */
  sameDayLimit: 30,
  /** 他の人のページ：最近の公開投稿の件数 */
  recentLimit: 3,
  /** 同じ日の文章：抜粋の文字数 */
  excerptChars: 140,
  /** 年の範囲（入力の妥当性チェック用） */
  minYear: 1900,
  maxYear: 2200,
  handlePattern: /^[a-z0-9_]{3,20}$/,
  maxDisplayNameChars: 40,
  maxBioChars: 400,
} as const;
