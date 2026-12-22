import type { Metadata } from "next";
import { publicApi } from "@/lib/server";

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params;
  const r = await publicApi<{ user: { display_name: string; bio: string } }>(`/api/users/${encodeURIComponent(decodeURIComponent(handle))}`);
  if (!r) return {};
  const title = `${r.user.display_name}の作品`;
  const description = r.user.bio.replace(/\s+/g, " ").slice(0, 120) || undefined;
  return { title, description, openGraph: { title, description, type: "profile" }, twitter: { card: "summary", title, description } };
}

export default function UserLayout({ children }: { children: React.ReactNode }) {
  return children;
}
