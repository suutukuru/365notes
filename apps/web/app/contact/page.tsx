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
        <li>うまく動かないとき</li>
        <li>預けている情報の開示・訂正・削除など（<Link href="/privacy" className="inline-link">手続き</Link>）</li>
        <li>公開を止められた作品のこと</li>
        <li>登録していない方が、権利を侵している作品などを見つけたとき（作品の題と、第何日かを添えてください）</li>
        <li>ご意見・ご要望</li>
      </ul>
      <p>
        退会は「私」の画面から、作品の通報はその作品の目次の下からできます。操作のことは、<Link href="/help">使い方・よくある質問</Link>もご覧ください。
      </p>
    </Doc>
  );
}
