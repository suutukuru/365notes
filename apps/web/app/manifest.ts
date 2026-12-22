import type { MetadataRoute } from "next";
import { SITE_NAME, SITE_SHORT } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_SHORT,
    description: "365日かけて、小説やエッセイを一冊書く。",
    lang: "ja",
    id: "/",
    scope: "/",
    categories: ["books", "productivity"],
    start_url: "/",
    display: "standalone",
    background_color: "#f7f2ea",
    theme_color: "#f7f2ea",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      // Android は、この絵を丸などに切り抜いて使う
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // アイコンの長押しから
    shortcuts: [
      { name: "続きを書く", url: "/" },
      { name: "自分の本", url: "/works" },
    ],
  };
}
