"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AppError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("RoomRoast route failed", error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-[#070912] px-5 text-center text-white">
      <section className="w-full max-w-xl rounded-[28px] border border-white/12 bg-[#11131d] p-7 shadow-2xl sm:p-10">
        <p className="text-xs font-black uppercase tracking-[.18em] text-orange-200">Room interrupted</p>
        <h1 className="display-font mt-4 text-4xl font-black sm:text-6xl">THE ROUND GLITCHED.</h1>
        <p className="mx-auto mt-4 max-w-md leading-relaxed text-white/55">
          We could not finish loading this screen. Your room data is still in this browser, so retry before starting over.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => unstable_retry()}
            className="focus-ring min-h-12 rounded-[14px] bg-white px-5 font-black text-black"
          >
            Retry this screen
          </button>
          <Link
            href="/"
            className="focus-ring inline-flex min-h-12 items-center justify-center rounded-[14px] border border-white/12 bg-white/5 px-5 font-black text-white"
          >
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
