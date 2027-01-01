import { redirect, notFound } from "next/navigation";
export default async function ListDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[1-9]\d{0,14}$/.test(id)) notFound();
  redirect(`/ranked/lists/${id}`);
}
