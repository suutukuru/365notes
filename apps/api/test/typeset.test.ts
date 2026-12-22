import { describe, expect, it } from "vitest";
import { countBody as webCount, insertMark, MARKS, tidyLines, tidyPaste, toRows } from "../../web/lib/typeset";
import { countBody } from "../src/lib/text";

const rows = (t: string, blankLines: "literal" | "paragraph" = "paragraph") =>
  toRows(t, { indent: true, blankLines }).map((r) => (r.pageBreak ? "〆" : "") + (r.scene ? "◇" : r.segs.map((s) => s.text).join("")));

describe("貼り付けた文を小説の形にする", () => {
  const cases: [string, string, string][] = [
    ["文の途中の改行をつなぐ", "今日は朝から\n雨が降っていた。\n傘を持たずに、\n家を出た。", "今日は朝から雨が降っていた。\n傘を持たずに、家を出た。"],
    ["一文ごとの空行をなくす", "朝が来た。\n\n雨だった。\n\n\n傘がない。", "朝が来た。\n雨だった。\n傘がない。"],
    ["空行で段落を分けた文は、段落の中をつなぐ", "朝が来た。\n雨だった。\n\n傘がない。\n走った。\n\n着いた。", "朝が来た。雨だった。\n傘がない。走った。\n着いた。"],
    ["会話文は独立させる", "彼は言った。\n「おはよう」\nそして笑った。\n\n「うん」\n\n「じゃあ」", "彼は言った。\n「おはよう」\nそして笑った。\n「うん」\n「じゃあ」"],
    ["閉じるまでの会話文はつなぐ", "「おはよう、\n今日は雨だね」\n彼女は笑った。", "「おはよう、今日は雨だね」\n彼女は笑った。"],
    ["目立って広い空きは残す", "朝。\n昼。\n夜。\n眠る。\n起きた。\n\n次の日。", "朝。\n昼。\n夜。\n眠る。\n起きた。\n[改行]\n次の日。"],
    ["見出しはつながない", "第一章\n朝が来た。\n\n夜明けの街\n雨だった。", "第一章\n朝が来た。\n夜明けの街\n雨だった。"],
    ["詩や一覧はつながない", "雨が降る\n傘がない\n走る", "雨が降る\n傘がない\n走る"],
    ["字下げした原稿はそのまま", "　朝が来た。\n　雨だった。\n「やあ」\n　夜。", "　朝が来た。\n　雨だった。\n「やあ」\n　夜。"],
    ["印は残し、前後の空行だけ詰める", "朝。\n\n[＊]\n\n夜。\n[改行]\n眠る。", "朝。\n[＊]\n夜。\n[改行]\n眠る。"],
    ["一行だけの文の改行は残す", "朝。\n", "朝。\n"],
  ];
  for (const [name, from, to] of cases)
    it(name, () => {
      expect(tidyPaste(from)).toBe(to);
      expect(tidyPaste(to)).toBe(to); // もう一度かけても変わらない
    });

  it("文字を失わない", () => {
    const strip = (s: string) => s.replace(/\[改行\]|\s/g, "");
    for (const [, from] of cases) expect(strip(tidyPaste(from))).toBe(strip(from));
  });

  it("すでにある文は、選んだ行だけも直せ、カーソルは同じ文字のところに残る", () => {
    const t = "朝、\n起きた。\n\n夜、\n眠る。";
    const all = tidyLines(t, 6, 6);
    expect(all.text).toBe("朝、起きた。\n夜、眠る。");
    expect(all.text.slice(0, all.start)).toBe("朝、起きた");
    expect(tidyLines(t, 9, 14).text).toBe("朝、\n起きた。\n\n夜、眠る。");
  });
});

describe("印の行", () => {
  it("空行は詰め、印のところだけ空ける", () => {
    expect(rows("朝。\n\n\n昼。\n[改行]\n夜。")).toEqual(["朝。", "昼。", "", "夜。"]);
    expect(rows("朝。\n\n昼。", "literal")).toEqual(["朝。", "", "昼。"]);
    for (const m of ["[＊]", "[*]", "［＊］", "[切り替え]", "[場面転換]"]) expect(rows(`朝。\n\n${m}\n\n夜。`, "literal")).toEqual(["朝。", "◇", "夜。"]);
    expect(rows("朝。\n[改ページ]\n[改行]\n夜。")).toEqual(["朝。", "〆", "夜。"]);
    expect(rows("文の中の[改行]は、そのまま。")).toEqual(["文の中の[改行]は、そのまま。"]);
  });
  it("印は独立した行に入る", () => {
    expect(insertMark("朝夜", 1, MARKS.scene)).toEqual({ text: "朝\n[＊]\n夜", start: 6, end: 6 });
  });
  it("字数に数えず、web と API で同じ", () => {
    for (const t of ["朝。\n[改行]\n夜。", "朝。\n[＊]\n夜。", "朝。\n［切り替え］\n[改ページ]\n夜。"]) expect([countBody(t), webCount(t)]).toEqual([4, 4]);
  });
});
