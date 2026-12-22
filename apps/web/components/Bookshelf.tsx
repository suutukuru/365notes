import Link from "next/link";
import type { PublicWork } from "@/lib/api";
import { unitOf } from "@/lib/dates";
import { workTitle } from "@/lib/works";
import { Cover } from "./Cover";

/** 公開中の作品の並び：表紙・題・書き手・何日まで出たか */
export function Bookshelf({ works, showAuthor = true }: { works: PublicWork[]; showAuthor?: boolean }) {
  return (
    <ul className="works">
      {works.map((w) => (
        <li key={w.id}>
          <Link href={`/read/${w.id}`} className="work">
            <Cover id={w.id} title={w.title} />
            <span className="work__body">
              <span className="work__title">{workTitle(w)}</span>
              {showAuthor && <span className="work__sub">{w.author.display_name}</span>}
              {w.synopsis && <span className="work__synopsis">{w.synopsis}</span>}
              <span className="work__meta">
                {w.finished ? `完結・${w.released}${unitOf(w)}` : `第${w.last_day}${unitOf(w)}まで`}・{w.chars.toLocaleString()}字{w.cheers > 0 && `・${w.cheers}人が楽しみに`}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
