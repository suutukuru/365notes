import type { Metadata, Viewport } from "next";
import { Klee_One, Noto_Serif_JP, Shippori_Mincho, Zen_Kaku_Gothic_New, Zen_Old_Mincho } from "next/font/google";
import { LookLab } from "@/components/LookLab";
import { ServiceWorker } from "@/components/ServiceWorker";
import { DEFAULT_LOOK, EARLY_LOOK, LOOK_LAB, lookAttributes } from "@/lib/look";
import { SessionProvider } from "@/lib/session";
import { SITE_NAME, SITE_SHORT } from "@/lib/site";
import "./globals.css";
import "./book.css";
import "./looks.css";

const mincho = Shippori_Mincho({
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  variable: "--font-mincho",
  display: "swap",
  preload: false,
});

const gothic = Zen_Kaku_Gothic_New({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  variable: "--font-gothic",
  display: "swap",
  preload: false,
});

// 本文の書体（設定で選んだものだけが読み込まれる）
const noto = Noto_Serif_JP({ weight: "400", variable: "--font-noto", display: "swap", preload: false });
const oldmin = Zen_Old_Mincho({ weight: "400", variable: "--font-oldmin", display: "swap", preload: false });
const klee = Klee_One({ weight: ["400", "600"], variable: "--font-klee", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: SITE_NAME, template: `%s ― ${SITE_NAME}` },
  applicationName: SITE_NAME,
  appleWebApp: { capable: true, title: SITE_SHORT, statusBarStyle: "default" },
  formatDetection: { telephone: false },
  description: "365日かけて、小説やエッセイを一冊書く。",
  robots: { index: false }, // 暫定：検索エンジンへの掲載は本人が選べるようにするまで控える
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f2ea",
  interactiveWidget: "resizes-content",
};

/** 新しい版に入れかわる途中などで、画面の部品が取れなかったら、一度だけ開き直す（続けては繰り返さない） */
const RETRY = `addEventListener("error",function(e){var t=e.target;if(!t||t.tagName!=="SCRIPT"||t.src.indexOf("/_next/static/")<0||!navigator.onLine)return;try{var k="365notes:retry",n=Date.now();if(n-(+sessionStorage.getItem(k)||0)<30000)return;sessionStorage.setItem(k,n)}catch(x){return}location.reload()},true)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" suppressHydrationWarning {...lookAttributes(DEFAULT_LOOK)} className={`${mincho.variable} ${gothic.variable} ${noto.variable} ${oldmin.variable} ${klee.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: RETRY }} />
        {LOOK_LAB && <script dangerouslySetInnerHTML={{ __html: EARLY_LOOK }} />}
        <ServiceWorker />
        <SessionProvider>{children}</SessionProvider>
        <LookLab />
      </body>
    </html>
  );
}
