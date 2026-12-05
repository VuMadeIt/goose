"use client";
import { use } from "react";
import { InviteLanding } from "@/features/invite/InviteLanding";

export function InviteFromParams({ params }: { params: Promise<{ token: string }> }) {
  return <InviteLanding token={use(params).token} />;
}
