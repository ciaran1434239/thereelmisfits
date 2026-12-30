import { ShowDetail } from "@/components/tv/show-detail";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string; season: string }>;
}) {
  return <ShowDetail {...await params} />;
}
