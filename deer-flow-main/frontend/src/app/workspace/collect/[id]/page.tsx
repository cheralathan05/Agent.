import { CollectWorkspace } from "@/components/collect/collect-workspace";

export default async function CollectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CollectWorkspace initialCollectionId={id} />;
}
