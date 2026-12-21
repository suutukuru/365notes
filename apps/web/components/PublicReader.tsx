"use client";

import Link from "next/link";
import { Colophon, EntryHeading } from "@/components/EntryParts";
import { Reader } from "@/components/Reader";
import type { PublicEntry } from "@/lib/api";

export function PublicReader({
  entry,
  prev,
  next,
  backHref,
  backLabel,
  extra,
}: {
  entry: PublicEntry;
  prev: string | null;
  next: string | null;
  backHref: string;
  backLabel: string;
  extra?: React.ReactNode;
}) {
  const h = entry.author.handle;
  return (
    <Reader
      content={entry.content}
      direction={entry.writing_direction}
      topBar={
        <>
          <Link href={backHref}>‹ {backLabel}</Link>
          <Link href={`/@${h}`}>{entry.author.display_name}</Link>
        </>
      }
      heading={<EntryHeading date={entry.date} direction={entry.writing_direction} recordedDate={entry.recorded_date} author={entry.author} />}
      colophon={
        <Colophon
          date={entry.date}
          recordedDate={entry.recorded_date}
          author={entry.author}
          chars={entry.char_count}
          prevHref={prev && `/@${h}/${prev}`}
          nextHref={next && `/@${h}/${next}`}
          extra={
            <>
              <Link href={`/@${h}/year/${entry.date.slice(0, 4)}`} className="btn btn--ghost">
                {entry.author.display_name}の{entry.date.slice(0, 4)}年をひらく
              </Link>
              {extra}
            </>
          }
        />
      }
    />
  );
}
