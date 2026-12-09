"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import LiveMap, { type MapPoint } from "@/app/components/festdash/LiveMap";
import { useWakeLock } from "@/utils/useWakeLock";
import { InstallSteps } from "./InstallSteps";

/**
 * Rescue (owner, 2026-12-08). One screen: choose what kind of help, press the
 * button, and your location goes to the response team's dispatch console
 * (/rescue/dispatch). While a request is live this page keeps sending your
 * position and shows the responder coming.
 *
 * Safety rules this page keeps:
 *   - "Call 911" is on screen in every state.
 *   - The button is offered only while a responder is on duty, so a request
 *     never goes to an empty room.
 *   - A request still goes through without GPS if the person says where they are.
 */
type Kind = "medical" | "safety" | "lost" | "other";
const KINDS: { key: Kind; label: string; icon: string }[] = [
  { key: "medical", label: "Medical help", icon: "✚" },
  { key: "safety", label: "I feel unsafe", icon: "🛡️" },
  { key: "lost", label: "Lost or separated", icon: "🧭" },
  { key: "other", label: "Something else", icon: "❔" },
];
type Active = {
  id: string; kind: Kind; note: string | null; status: "open" | "acknowledged";
  lat: number | null; lng: number | null; created_at: string; acknowledged_at: string | null;
  responder: { name: string; lat: number | null; lng: number | null } | null;
};
type Info = {
  signedIn: boolean; onDuty: number; active: Active | null; isResponder: boolean;
  /** The festival this person is checked in to: their request goes to its response team. */
  event: { id: string; name: string } | null;
  /** Events running now, to check in to from here. */
  events: { id: string; name: string; city: string | null }[];
};
type Perm = "unknown" | "granted" | "prompt" | "denied" | "unsupported";

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) { reject(new Error("unsupported")); return; }
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 });
  });
}

function Call911() {
  return (
    <a href="tel:911" className="block rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-center text-sm text-red-200">
      Life-threatening emergency? <span className="font-semibold underline underline-offset-4">Call 911</span> first.
    </a>
  );
}

export default function RescuePage() {
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [perm, setPerm] = useState<Perm>(() => (typeof navigator !== "undefined" && !navigator.geolocation ? "unsupported" : "unknown"));
  const [kind, setKind] = useState<Kind | null>(null);
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [noFix, setNoFix] = useState(false);
  const [me, setMe] = useState<MapPoint | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/rescue", { cache: "no-store" });
      setInfo(await r.json());
      setLoadError(false);
    } catch { setLoadError(true); }
  }, []);

  const active = info?.active ?? null;
  useWakeLock(!!active);
  // Tell the person when their request is closed by a responder, instead of
  // silently dropping them back on the button.
  const [hadActive, setHadActive] = useState(false);
  const [closedNote, setClosedNote] = useState(false);
  if (!!active !== hadActive) { setHadActive(!!active); setClosedNote(!active); }

  // Poll: fast while a request is live, slow otherwise (to keep "on duty" current).
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, active ? 6000 : 30000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load, active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Is location already allowed? Ask early, so it is on before it is needed.
  useEffect(() => {
    // Without the Permissions API the state stays "unknown", which shows the same Allow button as "prompt".
    if (typeof navigator === "undefined" || !navigator.geolocation || !navigator.permissions?.query) return;
    let status: PermissionStatus | null = null;
    const update = () => { if (status) setPerm(status.state as Perm); };
    navigator.permissions.query({ name: "geolocation" }).then((s) => { status = s; update(); s.addEventListener("change", update); }).catch(() => setPerm("prompt"));
    return () => { status?.removeEventListener("change", update); };
  }, []);

  async function turnOnLocation() {
    setError("");
    try { const pos = await getPosition(); setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setPerm("granted"); }
    catch (e) { if ((e as GeolocationPositionError)?.code === 1) setPerm("denied"); else setError("Couldn't get a location fix yet. Move into the open and try again."); }
  }

  // While a request is live, keep sending the position (about every 12 s).
  const activeId = active?.id ?? null;
  const lastSent = useRef(0);
  useEffect(() => {
    if (!activeId || typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMe(p);
        const now = Date.now();
        if (now - lastSent.current < 12000) return;
        lastSent.current = now;
        fetch(`/api/rescue/${activeId}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "location", ...p, accuracy: pos.coords.accuracy }),
        }).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [activeId]);

  async function send() {
    if (!kind || busy) return;
    setBusy(true); setError("");
    let point: { lat: number; lng: number; accuracy: number } | null = null;
    try {
      const pos = await getPosition();
      point = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
      setMe({ lat: point.lat, lng: point.lng });
    } catch { /* no fix: fall through to a described location */ }
    if (!point && !note.trim()) {
      setNoFix(true); setBusy(false);
      setError("We couldn't get your location. Type where you are below (camp, stage, landmark), then press Send again.");
      return;
    }
    try {
      const r = await fetch("/api/rescue", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, note, phone, ...(point ?? {}) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setError(j.error ?? "Couldn't send the request. Call 911 if this is life-threatening.");
      await load();
    } catch {
      setError("No connection. Call 911 if this is life-threatening, or find festival staff.");
    }
    setBusy(false);
  }

  // Say which festival you're at (a check-in), so the request reaches its team.
  const [pick, setPick] = useState("");
  async function setEvent(eventId: string | null) {
    setBusy(true); setError("");
    try {
      const r = eventId
        ? await fetch("/api/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId }) })
        : await fetch("/api/checkin", { method: "DELETE" });
      if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? "Couldn't change your festival. Try again.");
      await load();
    } catch { setError("No connection. Try again."); }
    setBusy(false);
  }

  async function cancel() {
    if (!active) return;
    setBusy(true);
    await fetch(`/api/rescue/${active.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel" }) }).catch(() => {});
    setConfirmCancel(false);
    await load();
    setBusy(false);
  }

  const wrap = "mx-auto min-h-screen max-w-md px-5 py-10";

  if (!info) {
    return (
      <main className={wrap}>
        <h1 className="mb-4 font-bebas text-5xl tracking-wide text-white">Rescue</h1>
        <Call911 />
        <p className="mt-6 text-sm text-neutral-400">{loadError ? "Can't reach NorthEDM right now. Call 911 or find festival staff." : "Loading…"}</p>
      </main>
    );
  }

  // ── A request is live ────────────────────────────────────────────
  if (active) {
    const taken = active.status === "acknowledged";
    const responderPoint = active.responder?.lat != null && active.responder?.lng != null ? { lat: active.responder.lat, lng: active.responder.lng } : null;
    const myPoint = me ?? (active.lat != null && active.lng != null ? { lat: active.lat, lng: active.lng } : null);
    return (
      <main className={wrap}>
        <h1 className="mb-4 font-bebas text-5xl tracking-wide text-white">Rescue</h1>
        <div className={`mb-4 rounded-2xl border p-5 ${taken ? "border-green-500/40 bg-green-500/10" : "border-orange-500/40 bg-orange-500/10"}`}>
          <p className="text-lg font-semibold text-white">
            {taken ? `${active.responder?.name ?? "A responder"} is on the way` : "Request sent"}
          </p>
          <p className="mt-1 text-sm text-neutral-300">
            {taken
              ? "Stay where you are if it is safe. Keep this page open so they can follow your location."
              : "Waiting for a responder to take it. Keep this page open. If nobody answers in a minute or two, or it gets worse, call 911."}
          </p>
          <p className="mt-2 font-dm-mono text-xs text-neutral-500">
            {KINDS.find((k) => k.key === active.kind)?.label} · sent {new Date(active.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            {myPoint ? " · location shared" : " · no location yet"}
          </p>
        </div>
        <Call911 />
        {myPoint && mapboxToken ? (
          <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
            <LiveMap token={mapboxToken} me={myPoint} runner={responderPoint} height={280} className=""
              route={responderPoint ? { from: responderPoint, to: myPoint } : null} />
          </div>
        ) : myPoint ? (
          <p className="mt-4 text-sm text-neutral-400">Your location is being shared: {myPoint.lat.toFixed(5)}, {myPoint.lng.toFixed(5)}.</p>
        ) : (
          <p className="mt-4 text-sm text-yellow-300">Your location isn&apos;t coming through. Allow location for this site if you can.</p>
        )}
        <div className="mt-6">
          {confirmCancel ? (
            <div className="flex gap-3">
              <button onClick={cancel} disabled={busy} className="flex-1 rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Yes, I&apos;m okay. Cancel it</button>
              <button onClick={() => setConfirmCancel(false)} className="flex-1 rounded-xl border border-white/15 px-4 py-3 text-sm text-neutral-300">Keep it open</button>
            </div>
          ) : (
            <button onClick={() => setConfirmCancel(true)} className="w-full rounded-xl border border-white/15 px-4 py-3 text-sm text-neutral-300 hover:bg-white/5">I&apos;m okay now, cancel the request</button>
          )}
        </div>
      </main>
    );
  }

  // ── Nothing live: the button ─────────────────────────────────────
  const offDuty = info.onDuty === 0;
  return (
    <main className={wrap}>
      <h1 className="font-bebas text-5xl tracking-wide text-white">Rescue</h1>
      <p className="mb-4 mt-1 text-sm text-neutral-400">Send your location to the on-site response team. Free to use.</p>
      <Call911 />
      {closedNote && (
        <p className="mt-4 rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm text-neutral-200">
          Your rescue request was closed. If you still need help, send a new one or call 911.
        </p>
      )}

      {info.isResponder && (
        <Link href="/rescue/dispatch" className="mt-4 block rounded-2xl border border-[#FF6B6B]/40 px-4 py-3 text-center text-sm font-semibold text-[#FF6B6B] hover:bg-[#FF6B6B]/10">
          You&apos;re a responder: open the dispatch console →
        </Link>
      )}

      {info.signedIn && (info.event ? (
        <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-neutral-300">
          You&apos;re checked in at <span className="font-semibold text-white">{info.event.name}</span>. Your request goes to its response team.{" "}
          <button type="button" onClick={() => setEvent(null)} disabled={busy} className="underline underline-offset-4 hover:text-white disabled:opacity-50">Not there?</button>
        </p>
      ) : info.events.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <label className="block text-sm font-semibold text-white" htmlFor="rescue-event">Which event are you at?</label>
          <p className="mt-1 text-xs text-neutral-400">Check in so your request reaches that event&apos;s own response team.</p>
          <div className="mt-3 flex gap-2">
            <select id="rescue-event" value={pick} onChange={(e) => setPick(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-neutral-900 px-3 py-2.5 text-sm text-white focus:outline-none">
              <option value="">Choose an event</option>
              {info.events.map((e) => <option key={e.id} value={e.id}>{e.name}{e.city ? ` · ${e.city}` : ""}</option>)}
            </select>
            <button type="button" onClick={() => pick && setEvent(pick)} disabled={!pick || busy}
              className="shrink-0 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black disabled:opacity-40">Check in</button>
          </div>
        </div>
      ) : null)}

      {!info.signedIn ? (
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center">
          <p className="text-sm text-neutral-300">Log in to use Rescue, so responders know who they are looking for.</p>
          <Link href="/login?next=/rescue" className="mt-4 inline-block rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-black">Log in</Link>
          <p className="mt-3 text-xs text-neutral-500">No account? <Link href="/signup?next=/rescue" className="underline underline-offset-4">Create one</Link> before you need it.</p>
        </div>
      ) : offDuty ? (
        <div className="mt-6 rounded-2xl border border-yellow-500/30 bg-yellow-500/10 p-5">
          <p className="font-semibold text-yellow-200">No response team is on duty right now</p>
          <p className="mt-1 text-sm text-neutral-300">
            {info.event
              ? `Nobody from ${info.event.name}'s response team is signed in yet. For help now, call 911 or find festival staff.`
              : "Rescue works when an event's medical or security team is signed in. If you're at an event, check in to it above. For help now, call 911 or find festival staff."}
          </p>
        </div>
      ) : (
        <>
          {perm !== "granted" && (
            <div className="mt-4 rounded-2xl border border-blue-400/30 bg-blue-500/10 p-4">
              <p className="text-sm font-semibold text-white">{perm === "denied" ? "Location is blocked for this site" : "Turn on location now"}</p>
              <p className="mt-1 text-xs text-neutral-300">
                {perm === "denied"
                  ? "Allow location for northedm.com in your browser or phone settings. Until then, you'll need to type where you are."
                  : perm === "unsupported"
                    ? "This device can't share a location. You'll need to type where you are."
                    : "Allow location before you need it, so responders can find you in one tap."}
              </p>
              {(perm === "prompt" || perm === "unknown") && (
                <button onClick={turnOnLocation} className="mt-3 rounded-xl bg-blue-400 px-4 py-2 text-xs font-semibold text-black">Allow location</button>
              )}
            </div>
          )}

          <p className="mb-2 mt-6 font-dm-mono text-xs uppercase tracking-widest text-neutral-500">What do you need?</p>
          <div className="grid grid-cols-2 gap-3">
            {KINDS.map((k) => (
              <button key={k.key} type="button" onClick={() => setKind(k.key)} aria-pressed={kind === k.key}
                className={`rounded-2xl border px-3 py-4 text-center transition ${kind === k.key ? "border-red-400 bg-red-500/20 text-white" : "border-white/10 bg-white/[0.03] text-neutral-300 hover:bg-white/[0.06]"}`}>
                <span className="block text-2xl" aria-hidden>{k.icon}</span>
                <span className="mt-1 block text-sm font-semibold">{k.label}</span>
              </button>
            ))}
          </div>

          <label className="mt-4 block">
            <span className="mb-1 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Where are you / what&apos;s happening {noFix || perm === "denied" || perm === "unsupported" ? "(needed)" : "(optional)"}</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500}
              placeholder="Camp, stage, landmark, what you can see"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-red-400/50 focus:outline-none" />
          </label>
          <label className="mt-3 block">
            <span className="mb-1 block font-dm-mono text-xs uppercase tracking-widest text-neutral-500">Phone number (optional)</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" maxLength={30} placeholder="So a responder can call you"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-neutral-600 focus:border-red-400/50 focus:outline-none" />
          </label>

          <button type="button" onClick={send} disabled={!kind || busy}
            className="mt-5 w-full rounded-2xl bg-red-600 px-6 py-5 text-lg font-bold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40">
            {busy ? "Sending…" : kind ? "Send rescue request" : "Choose what you need first"}
          </button>
          <p className="mt-2 text-center text-xs text-neutral-500">Your location and name go to the response team only.</p>
        </>
      )}
      {error && <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}

      <InstallSteps />
      {!info.isResponder && (
        <p className="mt-6 text-center text-sm text-neutral-400">
          Festival medical, security or harm reduction staff?{" "}
          <Link href="/rescue/respond" className="text-[#FF6B6B] underline underline-offset-4">Sign up as a first responder</Link>
        </p>
      )}
    </main>
  );
}
