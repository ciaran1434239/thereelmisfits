"use client";
import Link from "next/link";
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section
      className="bg-[#F8F5EE] text-[#191919] min-h-[55vh] py-20 px-5"
      role="alert"
    >
      <div className="max-w-xl mx-auto">
        <h1 className="text-4xl font-black mb-4">Temporary technical hitch</h1>
        <p className="mb-6">
          We couldn't load this page. Please try again in a moment.
        </p>
        <div className="flex flex-wrap items-center gap-5">
          <button
            onClick={reset}
            className="px-5 py-2 bg-[#c8201f] rounded text-white font-bold"
          >
            Try again
          </button>
          <Link href="/" className="font-bold text-[#c8201f] underline">
            Back home
          </Link>
        </div>
      </div>
    </section>
  );
}
