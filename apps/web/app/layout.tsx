import type { Metadata, Viewport } from "next";
import { Klee_One, Shippori_Mincho } from "next/font/google";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

const mincho = Shippori_Mincho({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-mincho",
  display: "swap",
  preload: false,
});

// 画面の文字：手書き風（ほんどこの標準に合わせる）
const klee = Klee_One({
  weight: ["400", "600"],
  subsets: ["latin"],
  variable: "--font-klee",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "365notes", template: "%s ― 365notes" },
  description: "自分の一年を一冊の本にする。そして、誰かの一年を読む。",
  robots: { index: false }, // 暫定：検索エンジンへの掲載は本人が選べるようにするまで控える
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f6f7fb",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" className={`${mincho.variable} ${klee.variable}`}>
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
