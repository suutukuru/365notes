"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { INFO_PAGES } from "@/lib/site";

/** 上の見出しの右：サイトの案内を開くメニュー */
export function Menu() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector("button")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab") return;
      // 開いているあいだは、メニューの中だけを移る
      const items = [...(panel.current?.querySelectorAll<HTMLElement>("a,button") ?? [])];
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement !== edge) return;
      e.preventDefault();
      (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const item = (href: string, label: string) => (
    <li key={href}>
      <Link href={href} aria-current={path === href ? "page" : undefined} onClick={() => setOpen(false)}>
        {label}
      </Link>
    </li>
  );
  return (
    <>
      <button ref={button} type="button" className="menu-btn" aria-label="メニュー" aria-expanded={open} onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div className="menu-overlay" onClick={close}>
            <nav ref={panel} className="menu" role="dialog" aria-modal="true" aria-label="メニュー" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="menu-btn" aria-label="閉じる" onClick={close}>
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
              <ul>{INFO_PAGES.slice(0, 2).map(([h, l]) => item(h, l))}</ul>
              <ul>{item("/settings", "読む画面・書く画面の設定")}</ul>
              <ul>{INFO_PAGES.slice(2).map(([h, l]) => item(h, l))}</ul>
            </nav>
          </div>,
          document.body,
        )}
    </>
  );
}
