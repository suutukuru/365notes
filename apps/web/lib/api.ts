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

export interface OwnWork {
  id: string;
  title: string;
  synopsis: string;
  start_date: string;
  days: number;
  writing_direction: Direction;
  visibility: Visibility;
  /** 書いた日数・字数・出した日数・楽しみにしている人の数 */
  written: number;
  chars: number;
  released: number;
  cheers: number;
}

export interface OwnPart {
  day: number;
  content: string;
  char_count: number;
  revision: number;
  /** 読者に出してあるか／出したあとに書き直しているか */
  released: boolean;
  changed: boolean;
  updated_at: string;
}

export interface PublicWork {
  id: string;
  title: string;
  synopsis: string;
  days: number;
  writing_direction: Direction;
  released: number;
  chars: number;
  last_day: number;
  cheers: number;
  author: { handle: string; display_name: string };
}

export interface TocPart {
  day: number;
  char_count: number;
  opening: string;
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Tokyo";
  } catch {
    return "Asia/Tokyo";
  }
}
