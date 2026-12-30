import { ShowDetail } from "@/components/tv/show-detail";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ region?: string }>;
}) {
  return <ShowDetail {...await params} region={(await searchParams).region} />;
}
