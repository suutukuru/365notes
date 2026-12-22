"use client";

import { useParams } from "next/navigation";
import { OpenWork } from "@/components/OpenWork";
import { parseSpot } from "@/lib/works";

/** 目次や暦から、ある日（回）の頁を開く */
export default function WorkDayPage() {
  const { id, day } = useParams<{ id: string; day: string }>();
  return <OpenWork key={`${id}/${day}`} id={id} spot={parseSpot(day)} />;
}
