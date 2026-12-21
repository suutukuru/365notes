import type { Direction, Visibility } from "./config";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public body: any,
  ) {
    super(code);
  }
}

export async function api<T = any>(method: string, path: string, body?: unknown, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "error", data);
  return data as T;
}

export interface Profile {
  handle: string;
  display_name: string;
  bio: string;
  timezone: string;
  default_direction: Direction;
}

export interface OwnEntry {
  date: string;
  content: string;
  char_count: number;
  visibility: Visibility;
  writing_direction: Direction;
  revision: number;
  created_at: string;
  recorded_date: string;
  late: boolean;
  updated_at: string;
}

export interface OwnDraft {
  date: string;
  content: string;
  writing_direction: Direction;
  base_revision: number;
  draft_revision: number;
  updated_at: string;
}

export interface PublicEntry {
  date: string;
  content: string;
  char_count: number;
  writing_direction: Direction;
  recorded_date: string | null;
  author: { handle: string; display_name: string };
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Tokyo";
  } catch {
    return "Asia/Tokyo";
  }
}
