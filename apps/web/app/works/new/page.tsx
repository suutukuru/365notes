"use client";

import { useRouter } from "next/navigation";
import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { WorkForm } from "@/components/WorkForm";
import { openMade } from "@/lib/works";

export default function NewWorkPage() {
  const router = useRouter();
  return (
    <Shell>
      <Gate>
        {({ userId, profile }) => (
          <main className="page fade-in">
            <section className="greeting">
              <h1 className="greeting__date">作品をはじめる</h1>
              <p className="greeting__sub">短い一冊からでも。長さは、あとからのばせます。</p>
            </section>
            <WorkForm userId={userId} profile={profile} onDone={(w) => {
                openMade(w); // 読み直しを待たずに開く
                router.replace(`/w/${w.id}`);
              }} />
          </main>
        )}
      </Gate>
    </Shell>
  );
}
