import Link from "next/link";
export const metadata = {
  title: "Critic standings",
  robots: { index: false, follow: true },
};
export default function CriticLeaguePage() {
  return (
    <section className="bg-[#F8F5EE] text-[#191919] min-h-[60vh] py-16 px-5">
      <div className="max-w-3xl mx-auto">
        <h1 className="font-display text-5xl mb-4">Critic standings</h1>
        <p className="mb-6">
          Audience voting is not part of the current beta. Until genuine
          audience results can be verified, we won't publish a leaderboard.
        </p>
        <Link href="/channels" className="text-[#c8201f] font-bold underline">
          Meet the critics
        </Link>
      </div>
    </section>
  );
}
