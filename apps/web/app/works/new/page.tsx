"use client";

import { useRouter } from "next/navigation";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { WorkForm } from "@/components/WorkForm";

export default function NewWorkPage() {
  const router = useRouter();
  return (
    <Shell>
      <Gate>
        {({ profile }) => (
          <main className="page fade-in">
            <section className="greeting">
              <h1 className="greeting__date">作品をはじめる</h1>
              <p className="greeting__sub">一日280字ほどで、365日後に文庫本一冊の長さになります。</p>
            </section>
            <WorkForm profile={profile} onDone={(w) => router.replace(`/w/${w.id}`)} />
          </main>
        )}
      </Gate>
    </Shell>
  );
}
