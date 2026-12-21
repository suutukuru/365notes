import type { Direction } from "./config";

/**
 * 実測によるページ分割（docs/DESIGN.md §7.2）。
 *
 * 1. 本文と同じ書体・字詰めの不可視要素に、全文を一度だけ流し込む（レイアウトは1回）。
 * 2. 各文字の矩形を Range で測り、何行目に置かれたかを求める。
 *    行の高さ（line-height）は一定なので、「行頭からの距離 ÷ 行の高さ」で行番号が決まる。
 *    空行も位置で数えるので正しく反映される。
 * 3. 行単位でページに詰める。ページの境目は必ず行頭になるため、
 *    句読点・閉じ括弧がページ頭に来ることはない（行内の禁則はブラウザの line-break: strict に任せる）。
 *
 * 縦書き（vertical-rl）では行が右から左へ進むので、右端からの距離で数える。
 */

export interface PaginateInput {
  text: string;
  direction: Direction;
  /** 1行の長さ（px）。横書き＝幅、縦書き＝高さ */
  inlineSize: number;
  /** 1ページの行方向の長さ（px）。横書き＝高さ、縦書き＝幅 */
  blockSize: number;
  /** 1ページ目だけ見出しのために空ける行数 */
  firstPageReservedLines: number;
  /** 本文と同じクラスを持つ測定用要素（画面外・不可視） */
  measurer: HTMLElement;
}

export interface PaginateResult {
  /** 各ページの開始オフセット（UTF-16 単位）。最後に text.length を含む */
  breaks: number[];
  linesPerPage: number;
  firstPageLines: number;
  lineHeight: number;
}

export function paginate(input: PaginateInput): PaginateResult {
  const { text, direction, inlineSize, blockSize, measurer } = input;
  const vertical = direction === "vertical";

  measurer.style.inlineSize = `${inlineSize}px`;
  measurer.style.blockSize = "auto";
  measurer.textContent = text.length ? text : "\u200b";

  const lineHeight = parseFloat(getComputedStyle(measurer).lineHeight) || 32;
  const linesPerPage = Math.max(1, Math.floor((blockSize + 0.5) / lineHeight));
  const firstPageLines = Math.max(1, linesPerPage - input.firstPageReservedLines);

  if (!text.length) {
    return { breaks: [0, 0], linesPerPage, firstPageLines, lineHeight };
  }

  const node = measurer.firstChild as Text;
  const box = measurer.getBoundingClientRect();
  const range = document.createRange();
  const lineOf = new Int32Array(text.length);
  let last = 0;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // サロゲートペアの後半は前半と同じ行
    if (code >= 0xdc00 && code <= 0xdfff && i > 0) {
      lineOf[i] = lineOf[i - 1]!;
      continue;
    }
    const end = code >= 0xd800 && code <= 0xdbff ? Math.min(i + 2, text.length) : i + 1;
    range.setStart(node, i);
    range.setEnd(node, end);
    const rects = range.getClientRects();
    const r = rects.length ? rects[rects.length - 1]! : null;
    if (r && (r.width > 0 || r.height > 0 || text[i] === "\n")) {
      const offset = vertical ? box.right - r.right : r.top - box.top;
      const line = Math.max(0, Math.floor((offset + lineHeight * 0.25) / lineHeight));
      // 行番号は後戻りしない（測定の揺れを吸収）
      last = Math.max(last, line);
    }
    lineOf[i] = last;
  }

  // 改行文字は「その行の終わり」に属させる（次ページの先頭が改行で始まらないように）
  for (let i = text.length - 1; i > 0; i--) {
    if (text[i] === "\n" && lineOf[i]! > lineOf[i - 1]! && text[i - 1] !== "\n") {
      lineOf[i] = lineOf[i - 1]!;
    }
  }

  const breaks = [0];
  let pageEndLine = firstPageLines;
  for (let i = 0; i < text.length; i++) {
    while (lineOf[i]! >= pageEndLine) {
      if (breaks[breaks.length - 1] !== i) breaks.push(i);
      pageEndLine += linesPerPage;
    }
  }
  breaks.push(text.length);
  return { breaks, linesPerPage, firstPageLines, lineHeight };
}

/** オフセットが何ページ目にあるか */
export function pageOfOffset(breaks: number[], offset: number): number {
  for (let p = 0; p < breaks.length - 1; p++) {
    if (offset < breaks[p + 1]!) return p;
  }
  return Math.max(0, breaks.length - 2);
}
