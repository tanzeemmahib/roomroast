import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#070912] px-5 text-center text-white">
      <section className="w-full max-w-xl rounded-[28px] border border-white/12 bg-[#11131d] p-7 shadow-2xl sm:p-10">
        <p className="text-xs font-black uppercase tracking-[.18em] text-orange-200">404 · Wrong room</p>
        <h1 className="display-font mt-4 text-5xl font-black sm:text-7xl">NOTHING TO ROAST HERE.</h1>
        <p className="mx-auto mt-4 max-w-md leading-relaxed text-white/55">
          That page left the lobby. Head home or enter a room code to get back into the game.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/" className="focus-ring inline-flex min-h-12 items-center justify-center rounded-[14px] bg-white px-5 font-black text-black">
            Back to home
          </Link>
          <Link href="/join" className="focus-ring inline-flex min-h-12 items-center justify-center rounded-[14px] border border-white/12 bg-white/5 px-5 font-black text-white">
            Join with code
          </Link>
        </div>
      </section>
    </main>
  );
}
