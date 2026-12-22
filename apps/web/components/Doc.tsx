import { OPERATOR, CONTACT_EMAIL, TERMS_DATE } from "@/lib/site";
import { Shell } from "./Masthead";

/** 読みもののページ（このサイトについて・規約など） */
export function Doc({ title, lead, children }: { title: string; lead?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Shell>
      <main className="page fade-in">
        <section className="greeting">
          <h1 className="greeting__date">{title}</h1>
          {lead && <p className="greeting__sub">{lead}</p>}
        </section>
        <div className="doc">{children}</div>
      </main>
    </Shell>
  );
}

/** 規約・プライバシーポリシーの頭：まだ確定していなければ、そう断る */
export function DocStatus() {
  if (OPERATOR && CONTACT_EMAIL && TERMS_DATE) return <p className="faint small">{TERMS_DATE} 制定</p>;
  return <p className="doc__draft">これは準備中の案です。運営者の名前と問い合わせ先を入れ、内容を確かめたうえで、正式な公開までに確定します。</p>;
}

export const operatorName = OPERATOR ?? "運営者名（準備中）";
