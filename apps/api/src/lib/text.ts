/** 文字数（サロゲートペア・結合文字を1字として数える） */
export function countChars(s: string): number {
  const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
  let n = 0;
  for (const _ of seg.segment(s)) n++;
  return n;
}

/**
 * 作品の字数。空白・改行・印だけの行（[改行] [＊] [改ページ]）と、見出しの印（中の文字は数える）、ルビの読み・傍点の記号は数えない
 * （apps/web/lib/typeset.ts の bodyText と同じ決まり）
 */
export function countBody(s: string): number {
  return countChars(
    s
      .replace(HEADLINE, "$1")
      .replace(/^[ \t　]*[[［][＃#]?(?:改行|空行|一行空き|一行あき|[＊*]|切り替え|切りかえ|切替|場面転換|改ページ)[\]］][ \t　]*$/gm, "")
      .replace(/《《([^《》\n]+)》》|[|｜]([^|｜《》\n]+)《[^《》\n]+》|([\p{Script=Han}々〆ヶ]+)《[^《》\n]+》/gu, (_, dots, base, kanji) => dots ?? base ?? kanji)
      .replace(/\s+/g, ""),
  );
}

/** 改行コードの統一と末尾の空白除去 */
export function normalizeContent(s: string): string {
  return s.replace(/\r\n?/g, "\n").trimEnd();
}

/** 見出しの行：[見出し：雨の街]。apps/web/lib/typeset.ts の headlineLine と同じ決まり */
const HEADLINE = /^[ \t　]*[[［][＃#]?見出し[ 　:：]*([^\]］\n]*)[\]］][ \t　]*$/gm;

/** 目次に出す見出しと、その文字の位置（本でそこを開くため） */
export function headlines(content: string | null): { text: string; at: number }[] {
  if (!content) return [];
  return [...content.matchAll(HEADLINE)].map((m) => ({ text: m[1]!.trim(), at: m.index + m[0].indexOf(m[1]!, m[0].indexOf("見出し") + 3) })).filter((h) => h.text);
}
