"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/lib/session";

export function Masthead() {
  const path = usePathname();
  const { status, profile } = useSession();
  const current = (p: string) => (path === p || (p !== "/" && path.startsWith(p)) ? "page" : undefined);
  return (
    <header className="masthead">
      <Link href="/" className="masthead__title">
        三六五
      </Link>
      <nav className="masthead__nav">
        {status === "authenticated" && profile ? (
          <>
            <Link href={`/book/${new Date().getFullYear()}`} aria-current={current("/book")}>
              暦
            </Link>
            <Link href="/random" aria-current={current("/random")}>
              偶然
            </Link>
            <Link href="/me" aria-current={current("/me")}>
              私
            </Link>
          </>
        ) : status === "anonymous" ? (
          <>
            <Link href="/random" aria-current={current("/random")}>
              偶然
            </Link>
            <Link href="/login" aria-current={current("/login")}>
              はじめる
            </Link>
          </>
        ) : null}
      </nav>
    </header>
  );
}
