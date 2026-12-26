"use client";
import { Box, Head, Table, useAdmin, when, words } from "@/components/Admin";

type Entry = { id: string; at: string; actor: string; role: string; action: string; target: string; detail: string };

// Who changed what. The server writes each line together with the change, and nothing in the app can edit or delete one.
export default function ActivityPage() {
  const { data, error } = useAdmin<{ log: Entry[] }>("activity", 15);
  return (
    <>
      <Head title="Activity" note="The last 200 changes made by staff" error={error} />
      <Box><Table head={["When", "Who", "Change", "On", "Details"]} empty={data ? "No changes yet." : "Loading…"}
        rows={(data?.log ?? []).map((l) => ({ key: l.id, cells: [when(l.at), `${l.actor} (${words(l.role)})`, words(l.action), <span key="t" className="font-mono text-xs">{l.target}</span>, l.detail] }))} /></Box>
    </>
  );
}
