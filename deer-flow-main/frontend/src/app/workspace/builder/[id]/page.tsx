import { BuilderWorkspace } from "@/components/app-builder/builder-workspace";

export default async function AppBuilderProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BuilderWorkspace initialProjectId={id} />;
}
