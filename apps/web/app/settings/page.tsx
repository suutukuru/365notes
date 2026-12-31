"use client";

import Link from "next/link";
import { BookPages } from "@/components/BookPages";
import { pageHeading } from "@/components/PageHeading";
import { ViewPanel } from "@/components/ViewPanel";
import { directionOf, useView } from "@/lib/view";

const SAMPLE = `　朝の光が、まだ冷たい机の上に落ちていた。
「今日は、何を書くの」
　そう訊かれて、しばらく黙っていた。書くことは、いつも書きはじめてから見つかる。
　窓の外では、｜紫陽花《あじさい》が雨を待っている。昨日より《《少しだけ》》濃い青だった。
　一行書いて、消して、また書く。そうして一日ぶんのページが、静かに埋まっていく。`;

/** 読む画面の設定（書く画面の設定は、書く画面の中だけに置く）。見本を見ながら決める（この端末に残る） */
export default function SettingsPage() {
  const view = useView();
  const direction = directionOf(view, "vertical");
  return (
    <div className="settings-page" data-paper={view.paper}>
      <header className="book__bar">
        <Link href="/me" className="book__side">
          ‹ 私
        </Link>
        <span className="book__date">読む画面の設定</span>
        <span />
      </header>
      <div className="book__stage">
        <BookPages
          key={direction}
          text={SAMPLE}
          direction={direction}
          rules={{ indent: true, blankLines: "paragraph" }}
          heading={pageHeading({ heading: "day", day: 12, date: null, dated: 1, direction })}
          title="見本"
          folio="12"
          canEdge={() => false}
          onEdge={() => false}
        />
      </div>
      <div className="settings-page__panel">
        <ViewPanel />
      </div>
    </div>
  );
}
