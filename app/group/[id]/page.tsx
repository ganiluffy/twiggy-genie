import { Suspense } from "react";
import GroupOrder from "./GroupOrder";

// The link id is only known at request time, so the page streams in behind a fallback.
export default function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="p-8 text-dust">Loading the group order…</main>}>
      <GroupOrder params={params} />
    </Suspense>
  );
}
