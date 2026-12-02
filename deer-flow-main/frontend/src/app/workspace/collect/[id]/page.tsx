"use client";

import { useParams } from "next/navigation";

import { CollectWorkspace } from "@/components/collect/collect-workspace";

export default function CollectDetailPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : undefined;
  return <CollectWorkspace initialCollectionId={id} />;
}
