import { isEditorialListId } from "@/lib/data/editorial-list-id";
import { redirect, notFound } from "next/navigation";
export default async function ListDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isEditorialListId(id)) notFound();
  redirect(`/ranked/lists/${id}`);
}
