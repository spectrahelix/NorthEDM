import Link from "next/link";
import { notFound } from "next/navigation";
import { serviceClient } from "@/utils/coordinator";
import { publicVendorIds } from "@/utils/vendorVisibility";
import { EVENT_COLS, checkinCounts, eventWhen, eventWhere, isOnNow, type FestEvent } from "@/utils/checkin";
import { onDutyCountFor } from "@/utils/rescue";
import { CheckInButton } from "@/app/components/FestCheckIn";

/**
 * One festival's page (owner, 2026-12-08): what a check-in connects a person
 * to. Today that is the event's details, how many people are checked in, its
 * vendors on NorthEDM (`local_events.vendor_ids`), FestDash and Rescue. New
 * links (artists, schedules, announcements) belong here, keyed on the event id.
 */
type Row = FestEvent & { description: string | null; source_url: string | null; vendor_ids: number[] | null };

async function load(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const admin = serviceClient();
  const { data } = await admin.from("local_events").select(`${EVENT_COLS}, description, source_url, vendor_ids`).eq("id", id).eq("status", "approved").maybeSingle();
  if (!data) return null;
  const event = data as Row;
  const ids = (event.vendor_ids ?? []).map(Number).filter(Number.isFinite);
  const [counts, visible, onDuty] = await Promise.all([
    checkinCounts(admin, [event.id]),
    ids.length ? publicVendorIds(ids) : Promise.resolve(new Set<number>()),
    onDutyCountFor(admin, event.id),
  ]);
  const shown = ids.filter((v) => visible.has(v));
  const { data: vendors } = shown.length
    ? await admin.from("vendors").select("id, name, category").in("id", shown).order("name")
    : { data: [] as { id: number; name: string; category: string | null }[] };
  return { event, here: counts.get(event.id) ?? 0, vendors: vendors ?? [], onDuty };
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await load(id);
  return d ? { title: d.event.name, description: `${d.event.name} on NorthEDM: check in, find its vendors, order on FestDash, and reach its Rescue response team.` } : { title: "Festival" };
}

export default async function FestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await load(id);
  if (!d) notFound();
  const { event, here, vendors, onDuty } = d;
  const live = isOnNow(event);

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-6 py-12">
      <Link href="/events" className="font-dm-mono text-xs uppercase tracking-widest text-neutral-500 hover:text-neutral-300">← All events</Link>
      <p className="mt-6 font-dm-mono text-xs uppercase tracking-[0.3em] text-[#7DD3FC]">{live ? "On now" : "Coming up"}</p>
      <h1 className="mt-2 font-bebas text-5xl leading-none tracking-wide text-white sm:text-6xl">{event.name}</h1>
      <p className="mt-3 text-neutral-300">{[eventWhen(event), eventWhere(event)].filter(Boolean).join(" · ")}</p>
      {event.description && <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-6 text-neutral-400">{event.description}</p>}

      <div className="mt-6 flex flex-wrap items-start gap-3">
        <CheckInButton eventId={event.id} next={`/fest/${event.id}`} />
        {event.source_url && (
          <a href={event.source_url} target="_blank" rel="noopener noreferrer" className="rounded-2xl border border-white/15 px-6 py-3 text-sm text-neutral-300 hover:bg-white/5">Official page ↗</a>
        )}
      </div>
      <p className="mt-3 font-dm-mono text-xs text-neutral-500">{here} {here === 1 ? "person" : "people"} checked in on NorthEDM</p>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <div className="rounded-3xl border border-red-500/30 bg-red-500/[0.06] p-6">
          <h2 className="font-bebas text-2xl tracking-wide text-white">🆘 Rescue</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-300">
            {onDuty > 0
              ? `${onDuty} responder${onDuty === 1 ? " is" : "s are"} on duty for this event. Check in, and one tap sends them your location.`
              : "No response team is signed in for this event right now. In an emergency call 911."}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/rescue" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500">Open Rescue</Link>
            <Link href="/rescue/respond" className="rounded-xl border border-white/15 px-4 py-2 text-sm text-neutral-300 hover:bg-white/5">Staff: sign up as a responder</Link>
          </div>
        </div>
        <div className="rounded-3xl border border-orange-500/25 bg-orange-950/20 p-6">
          <h2 className="font-bebas text-2xl tracking-wide text-white">FestEats · FestDash</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-300">Order food on FestEats and goods on FestDash, and have a runner bring them to your camp.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/festeats/order" className="inline-block rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-400">Order food</Link>
            <Link href="/festdash/order" className="inline-block rounded-xl border border-orange-500/40 px-4 py-2 text-sm font-semibold text-orange-300 hover:bg-orange-500/10">Order goods</Link>
          </div>
        </div>
      </div>

      <section className="mt-10">
        <h2 className="font-bebas text-3xl tracking-wide text-white">Vendors at this event</h2>
        {vendors.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-500">No NorthEDM vendors are linked to this event yet.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {vendors.map((v) => (
              <li key={v.id}>
                <Link href={`/marketplace/${v.id}`} className="block rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 transition hover:bg-white/[0.06]">
                  <span className="block font-semibold text-white">{v.name}</span>
                  {v.category && <span className="block text-xs uppercase tracking-widest text-neutral-500">{v.category}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
