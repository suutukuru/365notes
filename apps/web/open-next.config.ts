import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssets from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// 中身の決まった画面は、組み立てたときのものをそのまま返す（作り直しはしない）
export default defineCloudflareConfig({ incrementalCache: staticAssets, enableCacheInterception: true });
