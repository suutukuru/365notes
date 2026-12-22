/** 文字数（サロゲートペア・結合文字を1字として数える） */
export function countChars(s: string): number {
  const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
  let n = 0;
  for (const _ of seg.segment(s)) n++;
  return n;
}

/** 改行コードの統一と末尾の空白除去 */
export function normalizeContent(s: string): string {
  return s.replace(/\r\n?/g, "\n").trimEnd();
}
