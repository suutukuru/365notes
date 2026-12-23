"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Profile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Loading } from "./Loading";

/** ログインとプロフィールが必要な画面の門 */
export function Gate({ children }: { children: (ctx: { userId: string; profile: Profile }) => React.ReactNode }) {
  const { status, userId, profile } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
    else if (status === "authenticated" && !profile) router.replace("/keep");
  }, [status, profile, router]);
  if (status !== "authenticated" || !profile || !userId) return <Loading />;
  return <>{children({ userId, profile })}</>;
}
