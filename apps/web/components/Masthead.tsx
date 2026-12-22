"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";

/** 上の見出し：屋号だけ。行き先は下のタブで */
export function Masthead({ aside }: { aside?: React.ReactNode }) {
  return (
    <header className="masthead">
      <Link href="/" className="masthead__title">
        <span className="seal">綴</span>
        {SITE_NAME}
      </Link>
      {aside && <div className="masthead__aside">{aside}</div>}
    </header>
  );
}

const Icon = {
  shelf: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M5 5v14M9.5 5v14M5 5h4.5M5 19h4.5M9.5 7.5H14V19H9.5M15.2 7.6l3.9-1 3 11.3-3.9 1z" />
    </svg>
  ),
  toc: (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M9 6.5h11M9 12h11M9 17.5h11M4 6.5h1M4 12h1M4 17.5h1" />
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

/** 下のタブ */
export function TabBar() {
  const path = usePathname();
  const { status, profile } = useSession();
  const cur = (match: (p: string) => boolean) => (match(path) ? "page" : undefined);
  const authed = status === "authenticated" && profile;
  return (
    <nav className="tabbar" aria-label="メイン">
      <div className="tabbar__inner" style={authed ? undefined : { gridTemplateColumns: "repeat(3, 1fr)" }}>
        <Link href="/" aria-current={cur((p) => p === "/" || p.startsWith("/w"))}>
          {Icon.read}
          本
        </Link>
        {authed && (
          <Link href="/toc" aria-current={cur((p) => p.startsWith("/toc"))}>
            {Icon.toc}
            目次
          </Link>
        )}
        <Link href="/discover" aria-current={cur((p) => p.startsWith("/discover") || p.startsWith("/read") || p.startsWith("/u/") || p.startsWith("/@"))}>
          {Icon.shelf}
          本棚
        </Link>
        {authed ? (
          <Link href="/me" aria-current={cur((p) => p.startsWith("/me"))}>
            {Icon.me}
            私
          </Link>
        ) : (
          <Link href="/login" aria-current={cur((p) => p.startsWith("/login"))}>
            {Icon.enter}
            はじめる
          </Link>
        )}
      </div>
    </nav>
  );
}

/** 通常画面の枠：見出し＋本文＋タブ */
export function Shell({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <>
      <Masthead aside={aside} />
      {children}
      <TabBar />
    </>
  );
}
