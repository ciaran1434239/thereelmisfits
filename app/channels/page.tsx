import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { Avatar } from "@/components/home/avatar";
import { getCatalogue } from "@/lib/data/film-catalogue";
import { distinctScored } from "@/lib/data/critic-score";
import { summarizeCritics } from "@/lib/data/critic-roster";
import "../home.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "The critics", description: "Meet the YouTube film critics behind The Reel Misfits." };

export default async function ChannelsPage() {
  const [{ data: creators, error }, catalogue] = await Promise.all([
    supabase.from("creators").select("id,name,handle,avatar_url").order("name"),
    getCatalogue().catch(() => null),
  ]);
  if (error) throw error;
  const votes = distinctScored(
    (catalogue?.votes ?? []).map(v => ({ ...v, id: v.reviewId })),
    v => ({ creator: v.creator?.id, target: String(v.movie_id) }),
  );
  const stats = new Map(summarizeCritics(votes, Date.now()).map(c => [c.id, c]));
  const channels = creators ?? [];
  return (
    <div className="rm-home bg-[#F8F5EE] text-[#191919] min-h-[65vh]">
      <div className="wrap py-10 sm:py-14">
        <h1 className="font-[Barlow] text-5xl sm:text-6xl leading-none mb-3">Meet the <em>critics</em></h1>
        <p className="text-lg mb-8 max-w-2xl">The YouTube voices behind the verdicts. Explore their reviews and decide who you agree with.</p>
        {!catalogue && <p role="status" className="mb-6">Film review totals are temporarily unavailable.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-x-5 gap-y-10">
          {channels.map(c => {
            const total = stats.get(String(c.id));
            return (
              <Link key={c.id} href={`/channel/${encodeURIComponent(c.handle || String(c.id))}`} className="group min-w-0 flex flex-col items-center text-center gap-2 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c8201f]">
                <Avatar name={c.name} src={c.avatar_url} size={104} />
                <h2 className="font-[Barlow] text-2xl leading-tight group-hover:text-[#c8201f] break-words max-w-full">{c.name}</h2>
                {catalogue && <span className="text-sm text-[#595959]">{total?.count ?? 0} scored film reviews</span>}
                {total && total.count >= 5 && <strong className="text-[#191919] text-sm">{total.pct}% recommend rate</strong>}
              </Link>
            );
          })}
        </div>
        {!channels.length && <p>No critic profiles available yet.</p>}
      </div>
    </div>
  );
}
