"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, type Profile } from "./api";
import { clearAllLocal } from "./draftStore";
import { sendLeftovers } from "./usePart";

interface SessionState {
  status: "loading" | "anonymous" | "authenticated";
  userId: string | null;
  profile: Profile | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SessionState["status"]>("loading");
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const refresh = useCallback(async () => {
    try {
      const me = await api<{ user: { id: string }; profile: Profile | null }>("GET", "/api/me");
      // 別のユーザーでログインし直した場合、前のユーザーの退避原稿を消す
      const last = localStorage.getItem("365notes:last-user");
      if (last && last !== me.user.id) clearAllLocal(last);
      localStorage.setItem("365notes:last-user", me.user.id);
      setUserId(me.user.id);
      setProfile(me.profile);
      setStatus("authenticated");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUserId(null);
        setProfile(null);
        setStatus("anonymous");
      } else {
        setStatus((s) => (s === "loading" ? "anonymous" : s));
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    await api("POST", "/api/auth/sign-out", {}).catch(() => {});
    clearAllLocal(userId ?? undefined);
    localStorage.removeItem("365notes:last-user");
    setUserId(null);
    setProfile(null);
    setStatus("anonymous");
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // 送れないまま残っている文があれば送り直す
  useEffect(() => {
    if (!userId) return;
    const send = () => void sendLeftovers(userId);
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [userId]);

  return <Ctx.Provider value={{ status, userId, profile, refresh, signOut }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider is missing");
  return v;
}
