import type { Metadata } from "next";
import Link from "next/link";
import { Doc, operatorName } from "@/components/Doc";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = { title: "このサイトについて" };

export default function AboutPage() {
  return (
    <Doc title="このサイトについて">
      <p>{SITE_NAME}は、一日にすこしずつ書いて、一冊の本を書きあげるための場所です。長さは、7日・1ヶ月・1年から選べます。</p>
      <p>一日280字ほど。短い日があっても、書けない日があっても構いません。それでも一年続けると、およそ10万字、文庫本一冊ほどの長さになります。</p>

      <h2>大切にしていること</h2>
      <h3>まず、書くこと</h3>
      <p>自分の本を押すと、すぐに続きが書けます。区切りかたは自由です。日付と結びつけて、一日を一頁にすることもできます。</p>
      <h3>自分の本として、読めること</h3>
      <p>書いた日々は、一冊の本として積み重なります。縦書きの頁をめくって、はじめから読み返せます。</p>
      <h3>見せるかどうかは、自分で決めること</h3>
      <p>書いたものは、公開するまで、ほかの利用者からは見えません。公開は作品ごと、区切ったところごとに選べて、いつでもやめられます。</p>
      <h3>比べないこと</h3>
      <p>人気の順位はありません。読んだ人ができるのは、「続きを楽しみにしてる」と伝えることだけです。</p>

      <h2>ほかの人の本を読む</h2>
      <p>
        <Link href="/discover">みんなの本棚</Link>には、いま書かれている途中の作品が、新しく公開された順に並びます。
      </p>

      <h2>運営</h2>
      <p>{operatorName}</p>
    </Doc>
  );
}
