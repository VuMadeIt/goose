"use client";
import { use } from "react";
import { ForwardPage } from "@/features/invite/ForwardPage";

export function ForwardFromParams({ params }: { params: Promise<{ token: string }> }) {
  return <ForwardPage token={use(params).token} />;
}
