"use client";

import { useState } from "react";
import { api, type Heading, type OwnWork } from "@/lib/api";
import { dayLabel } from "@/lib/dates";
import { unitOf } from "@/lib/dates";

import { Choice, Toggle } from "./ViewPanel";

/** 頁のはじめに出すものの選択肢 */
export const headings = (label: string, dated: number): [Heading, string][] => [
  ["day", label],
  ...(dated
    ? ([
        ["day_date", `${label}と日付`],
        ["date", "日付"],
      ] as [Heading, string][])
    : []),
  ["none", "なし"],
];

/** 作品の体裁：書き手が決め、読む人にも同じに見える決まり。見る人ごとの表示（文字の大きさなど）は、ここには置かない */
export function WorkLayout({ work: initial }: { work: OwnWork }) {
  const [work, setWork] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const change = async (body: Partial<Pick<OwnWork, "heading" | "blank_lines">> & { indent?: boolean }) => {
    setError(null);
    try {
      setWork((await api<{ work: OwnWork }>("PATCH", `/api/me/works/${work.id}`, body)).work);
    } catch {
      setError("体裁を変えられませんでした");
    }
  };
  return (
    <>
      <h2 className="section-title">作品の体裁</h2>
      <p className="set__lead">本の形にしたときの決まりです。読む人にも、この通りに見えます。選ぶと、すぐ保存されます。</p>
      <Choice label={`${work.dated ? "一日" : "一回"}ごとの、はじめに出すもの`} value={work.heading} options={headings(dayLabel(1, work), work.dated)} onPick={(heading) => void change({ heading })} />
      <Toggle
        label="段落のはじめ"
        value={!!work.indent}
        onPick={(indent) => void change({ indent })}
        words={[
          ["on", "一字下げる"],
          ["off", "書いたまま"],
        ]}
        hint={work.indent ? "改行ごとに段落とみなします。「 などで始まる行と、空白を入れた行は下げません" : undefined}
      />
      <Choice
        label="空けた行"
        value={work.blank_lines}
        options={[
          ["paragraph", "詰める"],
          ["literal", "書いたとおり空ける"],
        ]}
        onPick={(blank_lines) => void change({ blank_lines })}
        hint={work.blank_lines === "paragraph" ? "空けたいところには [改行] を入れます" : undefined}
      />
      {error && <p className="error">{error}</p>}
    </>
  );
}
