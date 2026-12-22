"use client";

import Link from "next/link";
import { BookPages } from "@/components/BookPages";
import { pageHeading } from "@/components/PageHeading";
import { WritePanel, ViewPanel } from "@/components/ViewPanel";
import { directionOf, useView } from "@/lib/view";

const SAMPLE = `　朝の光が、まだ冷たい机の上に落ちていた。
「今日は、何を書くの」
　そう訊かれて、しばらく黙っていた。書くことは、いつも書きはじめてから見つかる。
　窓の外では、｜紫陽花《あじさい》が雨を待っている。昨日より《《少しだけ》》濃い青だった。
　一行書いて、消して、また書く。そうして一日ぶんの頁が、静かに埋まっていく。`;

/** 本の見え方・書き方。見本を見ながら決める（この端末に残る） */
export default function SettingsPage() {
  const view = useView();
  const direction = directionOf(view, "vertical");
  return (
    <div className="settings-page" data-paper={view.paper}>
      <header className="book__bar">
        <Link href="/me" className="book__side">
          ‹ 私
        </Link>
        <span className="book__date">本の見え方・書き方</span>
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
        <h2 className="section-title">書くとき</h2>
        <WritePanel />
        <p className="set__hint">この端末だけの設定です。段落の字下げや、頁の頭に日付を入れるかどうかは作品ごとに、本の右上の「あ」から決められます。</p>
      </div>
    </div>
  );
}
