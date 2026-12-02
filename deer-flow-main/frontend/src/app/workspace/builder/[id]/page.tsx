"use client";

import { useParams } from "next/navigation";

import { BuilderWorkspace } from "@/components/app-builder/builder-workspace";

export default function AppBuilderProjectPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : undefined;
  return <BuilderWorkspace initialProjectId={id} />;
}
