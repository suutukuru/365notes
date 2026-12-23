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
        {({ userId, profile }) => (
          <main className="page fade-in">
            <section className="greeting">
              <h1 className="greeting__date">作品をはじめる</h1>
              <p className="greeting__sub">短い一冊からでも。長さは、あとからのばせます。</p>
            </section>
            <WorkForm userId={userId} profile={profile} onDone={(w) => router.replace(`/w/${w.id}`)} />
          </main>
        )}
      </Gate>
    </Shell>
  );
}
