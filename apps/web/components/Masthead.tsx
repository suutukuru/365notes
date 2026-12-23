"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { endTabsIntro, tabsIntroduced } from "@/lib/entry";
import { useSession } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";
import { LookButton } from "./LookLab";
import { Menu } from "./Menu";

/** 上の見出し：屋号と、サイトの案内のメニュー。ふだんの行き先は下のタブで */
export function Masthead() {
  const { status, profile } = useSession();
  return (
    <header className="masthead">
      <Link href={status === "authenticated" && profile ? "/works" : "/"} className="masthead__title">
        <span className="seal">綴</span>
        {SITE_NAME}
      </Link>
      <div className="masthead__end">
        <LookButton />
        <Menu />
      </div>
    </header>
  );
}

const Icon = {
  shelf: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M5 5v14M9.5 5v14M5 5h4.5M5 19h4.5M9.5 7.5H14V19H9.5M15.2 7.6l3.9-1 3 11.3-3.9 1z" />
    </svg>
  ),
  read: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M12 6.5C10 5 7.5 4.5 4 4.8v13.5c3.5-.3 6 .2 8 1.7 2-1.5 4.5-2 8-1.7V4.8c-3.5-.3-6 .2-8 1.7z" />
      <path d="M12 6.5V20" />
    </svg>
  ),
  me: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </svg>
  ),
  enter: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M14 4h4.5c.8 0 1.5.7 1.5 1.5v13c0 .8-.7 1.5-1.5 1.5H14" />
      <path d="M4 12h11M11 8l4 4-4 4" />
    </svg>
  ),
};

const PEN = (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M5 19l1-4L16.5 4.5l3 3L9 18l-4 1zM14.5 6.5l3 3" />
  </svg>
);

/** はじめて本ができたときだけ、タブの使い分けを伝える */
function TabsIntro() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (tabsIntroduced()) return;
    setShow(true);
    return endTabsIntro; // ほかの画面へ移ったら、もう分かっている
  }, []);
  if (!show) return null;
  return (
    <p className="tabs-intro" role="status">
      <span>書いた本は「自分の本」に並びます。登録や設定は「私」にあります。</span>
      <button type="button" className="text-btn" onClick={() => (endTabsIntro(), setShow(false))}>
        閉じる
      </button>
    </p>
  );
}

/** 下のタブ */
export function TabBar() {
  const path = usePathname();
  const { status, profile, unread, waiting } = useSession();
  const cur = (match: (p: string) => boolean) => (match(path) ? "page" : undefined);
  const authed = status === "authenticated";
  return (
    <>
    <nav className="tabbar" aria-label="メイン">
      {/* 書く画面だけに出す（ほかの画面では、タブが高くなると下のボタンが隠れる） */}
      {authed && /^\/w\/[^/]+$/.test(path) && <TabsIntro />}
      <div className="tabbar__inner">
        {/* 何冊も書いていることがあるので、書く画面ではなく一覧へ。書く画面はアプリを開いたときに出る */}
        <Link href={authed && profile ? "/works" : "/"} aria-current={cur((p) => p === "/" || p.startsWith("/w"))}>
          {Icon.read}
          自分の本
        </Link>
        <Link href="/discover" aria-current={cur((p) => p.startsWith("/discover") || p.startsWith("/read") || p.startsWith("/u/") || p.startsWith("/@"))}>
          {Icon.shelf}
          みんなの本棚
        </Link>
        {authed ? (
          <Link href="/me" aria-current={cur((p) => p.startsWith("/me") || p.startsWith("/notices") || p.startsWith("/admin"))}>
            {Icon.me}
            私
            {unread + waiting > 0 && <span className="dot" role="img" aria-label="お知らせがあります" />}
          </Link>
        ) : (
          <Link href="/login" aria-current={cur((p) => p.startsWith("/login"))}>
            {Icon.enter}
            ログイン
          </Link>
        )}
      </div>
    </nav>
    {/* 見た目で「書くの丸ボタン」を選んだときだけ出る。書く画面では要らない */}
    {authed && profile && path !== "/" && !path.startsWith("/w/") && (
      <Link href="/" className="tabbar__pen">
        {PEN}
        書く
      </Link>
    )}
    </>
  );
}

/** 通常画面の枠：見出し＋本文＋タブ */
export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Masthead />
      {children}
      <TabBar />
    </>
  );
}
