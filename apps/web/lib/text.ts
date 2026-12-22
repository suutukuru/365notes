let segmenter: Intl.Segmenter | null = null;

/** 見た目の文字数（結合文字・絵文字を1字と数える）。末尾の空白は保存のときに除かれるので数えない */
export function countGraphemes(s: string): number {
  const t = s.trimEnd();
  if (!segmenter) segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  let n = 0;
  for (const _ of segmenter.segment(t)) n++;
  return n;
}
