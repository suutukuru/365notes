import type { Context } from "hono";

export function notFound(c: Context) {
  // 非公開と「存在しない」を区別しない。本文・ヘッダとも完全に同一にする
  return c.json({ error: "not_found" }, 404);
}

export function badRequest(c: Context, error: string) {
  return c.json({ error }, 400);
}

export async function readJson(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const v = await c.req.json();
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
