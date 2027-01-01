import Link from "next/link";
import { supabase } from "@/lib/supabase";
export const dynamic = "force-dynamic";
export const metadata = { title: "Editorial lists" };
export default async function ChartsPage() {
  const { data, error } = await supabase
    .from("charts")
    .select("id,title,subtitle,image_url,published_at")
    .eq("status", "published")
    .order("published_at", { ascending: false });
  if (error) throw error;
  const lists = data ?? [];
  return (
    <div className="min-h-[65vh] bg-[#F8F5EE] text-[#191919] px-4 sm:px-8 py-12">
      <div className="mx-auto max-w-5xl">
        <h1 className="font-display text-5xl mb-6">
          Editorial <span className="text-[#c8201f]">lists</span>
        </h1>
        {!lists.length ? (
          <p className="mb-8">
            No editorial lists have been published yet. In the meantime, explore
            the live film rankings.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8 mb-8">
            {lists.map((list) => (
              <Link
                key={list.id}
                href={`/ranked/lists/${list.id}`}
                className="group"
              >
                {list.image_url && (
                  <img
                    src={list.image_url}
                    alt=""
                    className="aspect-video w-full object-cover rounded-sm mb-3"
                    loading="lazy"
                  />
                )}
                <h2 className="text-xl font-bold group-hover:text-[#c8201f]">
                  {list.title}
                </h2>
                {list.subtitle && (
                  <p className="mt-1 text-black/70">{list.subtitle}</p>
                )}
              </Link>
            ))}
          </div>
        )}
        <Link href="/ranked" className="font-bold text-[#c8201f] underline">
          Explore film charts
        </Link>
      </div>
    </div>
  );
}
