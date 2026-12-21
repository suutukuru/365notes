"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, type Profile } from "./api";
import { clearAllLocal } from "./draftStore";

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

  return <Ctx.Provider value={{ status, userId, profile, refresh, signOut }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider is missing");
  return v;
}
