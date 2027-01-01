import Link from "next/link";
export const metadata = {
  title: "Community polls",
  robots: { index: false, follow: true },
};
export default function PollsPage() {
  return (
    <section className="min-h-[60vh] bg-[#F8F5EE] text-[#191919] px-5 py-16">
      <div className="max-w-3xl mx-auto">
        <h1 className="font-display text-5xl mb-4">Community polls</h1>
        <p className="mb-6">
          Community voting isn't open yet. For now, explore the films dividing
          the critics.
        </p>
        <Link href="/clash" className="font-bold text-[#c8201f] underline">
          Clash of the Critics
        </Link>
      </div>
    </section>
  );
}
