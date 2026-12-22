/** 文字数（サロゲートペア・結合文字を1字として数える） */
export function countChars(s: string): number {
  const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
  let n = 0;
  for (const _ of seg.segment(s)) n++;
  return n;
}

/**
 * 作品の字数。空白・改行・印だけの行（[改行] [＊] [改ページ]）と、ルビの読み・傍点の記号は数えない
 * （apps/web/lib/typeset.ts の bodyText と同じ決まり）
 */
export function countBody(s: string): number {
  return countChars(
    s
      .replace(/^[ \t　]*[[［][＃#]?(?:改行|空行|一行空き|一行あき|[＊*]|切り替え|切りかえ|切替|場面転換|改ページ)[\]］][ \t　]*$/gm, "")
      .replace(/《《([^《》\n]+)》》|[|｜]([^|｜《》\n]+)《[^《》\n]+》|([\p{Script=Han}々〆ヶ]+)《[^《》\n]+》/gu, (_, dots, base, kanji) => dots ?? base ?? kanji)
      .replace(/\s+/g, ""),
  );
}

/** 改行コードの統一と末尾の空白除去 */
export function normalizeContent(s: string): string {
  return s.replace(/\r\n?/g, "\n").trimEnd();
}
