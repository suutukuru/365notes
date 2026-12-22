import Link from "next/link";

/** 運営が公開を止めている作品の、書き手への断り */
export function SuspendedNote() {
  return (
    <p className="doc__draft" role="note">
      この作品は、<Link href="/terms" className="inline-link">利用規約</Link>にもとづき、運営が公開を止めています。書いた文はそのまま残っていて、続きも書けます。心当たりがないときは<Link href="/contact" className="inline-link">お問い合わせ</Link>ください。
    </p>
  );
}
