import { Suspense } from "react";
import Explore from "./Explore";

// Filters live in the URL (?q=&cuisine=&sort=), which is only known at request time, so the page streams in.
export default function ExplorePage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-7xl px-4 py-10 text-dust md:px-6">Loading dishes…</main>}>
      <Explore />
    </Suspense>
  );
}
