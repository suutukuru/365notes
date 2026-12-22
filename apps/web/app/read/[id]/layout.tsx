import type { Metadata } from "next";
import { publicApi } from "@/lib/server";

/** リンクを送ったときに出る題とあらすじ。見られない作品は、存在しない作品と同じく、サイトの名前のまま */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const r = await publicApi<{ work: { title: string; synopsis: string; author: { display_name: string } } }>(`/api/works/${encodeURIComponent(id)}`);
  if (!r) return {};
  const title = `『${r.work.title || "無題"}』${r.work.author.display_name}`;
  const description = r.work.synopsis.replace(/\s+/g, " ").slice(0, 120) || undefined;
  return { title, description, openGraph: { title, description, type: "book" }, twitter: { card: "summary", title, description } };
}

export default function ReadLayout({ children }: { children: React.ReactNode }) {
  return children;
}
