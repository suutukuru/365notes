"use client";

import { useParams } from "next/navigation";
import { Editor } from "@/components/Editor";
import { Gate } from "@/components/Gate";
import { isValidDate, todayIn } from "@/lib/dates";

export default function WritePage() {
  const { date } = useParams<{ date: string }>();
  if (!isValidDate(date)) return <p className="empty-note">その日はありません</p>;
  return (
    <Gate>
      {({ userId, profile }) => (
        <Editor
          key={date}
          userId={userId}
          date={date}
          today={todayIn(profile.timezone)}
          defaultDirection={profile.default_direction}
        />
      )}
    </Gate>
  );
}
