"use client";

import { Gate } from "@/components/Gate";
import { Shell } from "@/components/Masthead";
import { MyWorks } from "@/components/MyWorks";

/** 自分の本の一覧（はじめの画面 / と同じもの） */
export default function WorksPage() {
  return (
    <Shell>
      <Gate>{({ userId, profile }) => <MyWorks userId={userId} profile={profile} />}</Gate>
    </Shell>
  );
}
