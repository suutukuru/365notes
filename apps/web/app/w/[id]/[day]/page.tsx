"use client";

import { useParams } from "next/navigation";
import { OpenWork } from "@/components/OpenWork";

/** 目次や暦から、ある日の頁を開く */
export default function WorkDayPage() {
  const { id, day } = useParams<{ id: string; day: string }>();
  const n = Math.max(1, Math.floor(Number(day)) || 1);
  return <OpenWork key={`${id}/${n}`} id={id} day={n} />;
}
