"use client";
import { useSyncExternalStore } from "react";

/**
 * "Save Rescue to your phone" (owner, 2026-12-08): the steps for iPhone and
 * Android, with this phone's steps opened first. /rescue has its own manifest
 * (app/rescue/layout.tsx), so the saved icon opens on the Rescue button.
 */
type Platform = "ios" | "android" | "other";
type Snapshot = `${Platform}:${"app" | "web"}`;

function read(): Snapshot {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const platform: Platform = ios ? "ios" : /Android/.test(ua) ? "android" : "other";
  const app = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return `${platform}:${app ? "app" : "web"}`;
}
const never = () => () => {};

const STEPS: Record<"ios" | "android", { title: string; steps: string[] }> = {
  ios: {
    title: "iPhone (Safari)",
    steps: [
      "Open northedm.com/rescue in Safari. It has to be Safari: a link opened inside Facebook or Instagram can't save to your home screen.",
      "Tap the Share button, the square with an arrow pointing up.",
      "Scroll down and tap Add to Home Screen.",
      "Tap Add. A red Rescue icon appears on your home screen.",
    ],
  },
  android: {
    title: "Android (Chrome)",
    steps: [
      "Open northedm.com/rescue in Chrome.",
      "Tap the three dots at the top right.",
      "Tap Add to Home screen, or Install app.",
      "Tap Install. A red Rescue icon appears on your home screen.",
    ],
  },
};

export function InstallSteps() {
  const snap = useSyncExternalStore<Snapshot>(never, read, () => "other:web");
  const [platform, mode] = snap.split(":") as [Platform, "app" | "web"];

  if (mode === "app") {
    return (
      <p id="install" className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-center text-xs text-neutral-400">
        Rescue is saved on this phone. Stay logged in and keep location allowed so it&apos;s ready when you need it.
      </p>
    );
  }
  const order: ("ios" | "android")[] = platform === "android" ? ["android", "ios"] : ["ios", "android"];
  return (
    <section id="install" className="mt-10 scroll-mt-24 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="font-bebas text-2xl tracking-wide text-white">Save Rescue to your phone</h2>
      <p className="mt-1 text-sm text-neutral-400">
        Do this before the festival. It puts a Rescue icon on your home screen that opens straight on the button, like an app. It&apos;s free.
      </p>
      <div className="mt-4 space-y-3">
        {order.map((key) => (
          <details key={key} open={platform === key || (platform === "other" && key === "ios")} className="rounded-xl border border-white/10 bg-neutral-950/60 px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold text-white">{STEPS[key].title}</summary>
            <ol className="mt-3 space-y-2">
              {STEPS[key].steps.map((s, i) => (
                <li key={i} className="flex gap-3 text-sm text-neutral-300">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-500/20 font-dm-mono text-[11px] text-red-200">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>
      <p className="mt-4 text-xs text-neutral-500">
        Then open it once from the icon, log in, and tap Allow location. It needs a data signal to send a request; without one, call 911 or find festival staff.
      </p>
    </section>
  );
}
