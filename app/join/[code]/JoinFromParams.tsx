"use client";
import { use } from "react";
import { JoinForm } from "@/features/onboarding/JoinForm";

export function JoinFromParams({ params }: { params: Promise<{ code: string }> }) {
  return <JoinForm code={use(params).code} />;
}
