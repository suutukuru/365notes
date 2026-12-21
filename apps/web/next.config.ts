import type { NextConfig } from "next";

const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:8787";

const nextConfig: NextConfig = {
  devIndicators: false,
  async rewrites() {
    return [
      // 開発時は API Worker へ中継（本番は同一ドメインで /api/* を Worker にルーティング）
      { source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` },
      // /@handle 形式の URL（App Router の @ は並列ルートと衝突するため /u/ に書き換え）
      { source: "/@:handle", destination: "/u/:handle" },
      { source: "/@:handle/:rest*", destination: "/u/:handle/:rest*" },
    ];
  },
};

export default nextConfig;
