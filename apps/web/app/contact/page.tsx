import type { Metadata } from "next";
import Link from "next/link";
import { Doc } from "@/components/Doc";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = { title: "お問い合わせ" };

export default function ContactPage() {
  return (
    <Doc title="お問い合わせ">
      {CONTACT_EMAIL ? (
        <>
          <p>次のアドレスまで、メールでお知らせください。</p>
          <p>
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </p>
        </>
      ) : (
        <p className="doc__draft">問い合わせ先は準備中です。正式な公開までに、ここに載せます。</p>
      )}
      <h2>ここで受けること</h2>
      <ul>
        <li>うまく動かないとき、パスワードを忘れたとき</li>
        <li>登録の削除や、預けている情報の確認</li>
        <li>権利を侵している作品や、規約に反する作品を見つけたとき（作品の題と、第何日かを添えてください）</li>
        <li>ご意見・ご要望</li>
      </ul>
      <p>
        操作のことは、<Link href="/help">使い方・よくある質問</Link>もご覧ください。
      </p>
    </Doc>
  );
}
