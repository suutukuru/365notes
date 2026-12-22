"use client";

import { useParams } from "next/navigation";
import { OpenWork } from "@/components/OpenWork";

export default function WorkPage() {
  const { id } = useParams<{ id: string }>();
  return <OpenWork key={id} id={id} />;
}
