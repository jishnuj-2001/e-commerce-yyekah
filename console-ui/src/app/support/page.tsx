import { redirect } from "next/navigation";

type Sp = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string | undefined {
  if (Array.isArray(v)) return v[0];
  return v;
}

export default async function LegacySupportPage({
  searchParams,
}: {
  searchParams: Promise<Sp>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  const ticket = first(sp.ticket);
  const queue = first(sp.queue);
  if (ticket) qs.set("ticket", ticket);
  if (queue) qs.set("queue", queue);
  const q = qs.toString();
  redirect(q ? `/experience/support?${q}` : "/experience/support");
}
