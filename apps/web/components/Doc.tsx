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

/** よくある質問の一つ。質問だけを並べ、押すと答えが開く */
export function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="faq">
      <summary>{q}</summary>
      <div className="faq__a">{children}</div>
    </details>
  );
}

/** 規約・プライバシーポリシーの頭：運営者名などが決まるまでは、試験公開中だと断る */
export function DocStatus() {
  if (OPERATOR && CONTACT_EMAIL && TERMS_DATE) return <p className="faint small">{TERMS_DATE} 制定</p>;
  return <p className="doc__draft">いまは試験公開中で、運営者の名前と問い合わせ先は準備中です。正式に公開するまでに書き加えます。内容を変えるときは、前もって本サービスの中でお知らせします。</p>;
}

export const operatorName = OPERATOR ?? "運営者名（準備中）";
