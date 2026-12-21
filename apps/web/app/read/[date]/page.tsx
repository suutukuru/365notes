"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Colophon, EntryHeading } from "@/components/EntryParts";
import { Gate } from "@/components/Gate";
import { Reader } from "@/components/Reader";
import { api, type OwnEntry } from "@/lib/api";

/** 自分の投稿を本として読む（非公開も） */
export default function ReadOwnPage() {
  const { date } = useParams<{ date: string }>();
  return <Gate>{({ profile }) => <OwnReader key={date} date={date} handle={profile.handle} name={profile.display_name} />}</Gate>;
}

function OwnReader({ date, handle, name }: { date: string; handle: string; name: string }) {
  const [data, setData] = useState<{ entry: OwnEntry | null; prev: string | null; next: string | null } | null>(null);
  useEffect(() => {
    api("GET", `/api/me/entries/${date}`).then(setData).catch(() => setData({ entry: null, prev: null, next: null }));
  }, [date]);
  if (!data) return <div className="loading">ひらいています</div>;
  const e = data.entry;
  if (!e) {
    return (
      <main className="page">
        <p className="empty-note">この日は、まだ白紙です</p>
        <p style={{ textAlign: "center" }}>
          <Link href={`/write/${date}`} className="btn btn--shu">
            綴る
          </Link>
        </p>
      </main>
    );
  }
  const year = date.slice(0, 4);
  return (
    <Reader
      content={e.content}
      direction={e.writing_direction}
      topBar={
        <>
          <Link href={`/book/${year}`}>‹ 暦</Link>
          <span className="small">
            <span className={`visibility ${e.visibility === "public" ? "is-public" : ""}`}>
              <span className="visibility__dot" />
              {e.visibility === "public" ? "ひらいている" : "とじている"}
            </span>
          </span>
          <Link href={`/write/${date}`}>書き直す</Link>
        </>
      }
      heading={<EntryHeading date={date} direction={e.writing_direction} recordedDate={e.late ? e.recorded_date : null} author={{ handle, display_name: name }} />}
      colophon={
        <Colophon
          date={date}
          recordedDate={e.late ? e.recorded_date : null}
          chars={e.char_count}
          prevHref={data.prev && `/read/${data.prev}`}
          nextHref={data.next && `/read/${data.next}`}
          extra={
            <Link href={`/write/${date}`} className="btn btn--primary">
              書き直す
            </Link>
          }
        />
      }
    />
  );
}
