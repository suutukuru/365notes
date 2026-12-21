import Link from "next/link";
import { kanjiYear } from "@/lib/dates";

export interface ShelfBook {
  year: number;
  entries: number;
}

/** 本棚：年ごとの背表紙（和色の布装） */
export function Shelf({ books, hrefFor }: { books: ShelfBook[]; hrefFor: (year: number) => string }) {
  if (books.length === 0) return <p className="empty-note">まだ本はありません</p>;
  return (
    <div className="shelf">
      {books.map((b) => (
        <Link key={b.year} href={hrefFor(b.year)} className={`spine ${b.entries === 0 ? "spine--empty" : ""}`}>
          <span className="spine__title">{kanjiYear(b.year)}</span>
          <span className="spine__count">{b.entries}日</span>
        </Link>
      ))}
    </div>
  );
}
