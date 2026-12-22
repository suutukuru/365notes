"use client";

import { useRouter } from "next/navigation";
import { setAfterLogin, type AfterLogin } from "./entry";
import { useSession } from "./session";

/**
 * 公開など、登録（と書き手の名前）が要ることの前に呼ぶ。足りなければ登録の画面へ送り、false を返す。
 * 断るのはサーバで、ここは先回りして案内するだけ
 */
export function useNeedsRegistration() {
  const { status, guest, named } = useSession();
  const router = useRouter();
  return (after: AfterLogin, needsName = true): boolean => {
    if (status === "authenticated" && !guest && (named || !needsName)) return true;
    setAfterLogin(after);
    router.push(status === "authenticated" ? "/keep" : "/login");
    return false;
  };
}
