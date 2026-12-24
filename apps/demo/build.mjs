// お試し版を dist/ に組み立てる（index.html・app.js・app.css）。アーティファクトとして公開する
import * as esbuild from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
mkdirSync(here("dist"), { recursive: true });
await esbuild.build({
  entryPoints: { app: here("src/main.tsx") },
  outdir: here("dist"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022", "safari16"],
  jsx: "automatic",
  minify: false,
  legalComments: "none",
  loader: { ".sql": "text", ".wasm": "binary" },
  alias: {
    "next/link": here("src/shim/link.tsx"),
    "@/lib/browser": here("src/shim/browser.ts"),
    "@/lib/bookPdf": here("src/shim/bookPdf.ts"),
    "@/lib/keys": here("src/shim/keys.ts"),
    "next/navigation": here("src/shim/navigation.ts"),
  },
  define: { "process.env.NEXT_PUBLIC_DEMO": '"1"', "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
  logOverride: { "unsupported-directive": "silent" },
});
copyFileSync(here("index.html"), here("dist/index.html"));
console.log("built dist/");
