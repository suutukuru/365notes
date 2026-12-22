"use client";

import { useParams } from "next/navigation";
import { Gate } from "@/components/Gate";
import { MyBook } from "@/components/MyBook";
import { isValidDate, todayIn } from "@/lib/dates";

/** 自分の本を、ある日の頁で開く（目次から） */
export default function DayInBookPage() {
  const { date } = useParams<{ date: string }>();
  if (!isValidDate(date)) return <p className="empty-note">その日はありません</p>;
  return (
    <Gate>
      {({ userId, profile }) => (
        <MyBook key={date} userId={userId} profile={profile} today={todayIn(profile.timezone)} start={date} />
      )}
    </Gate>
  );
}
