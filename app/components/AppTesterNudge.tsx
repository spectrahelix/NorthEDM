"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// "Help test the Android app" card. Shown only when there is something to do —
// see utils/appTesting.ts.
//
//   <AppTesterNudge />           the welcome screen: every new member sees it.
//   <AppTesterNudge sitewide />  the layout, for signed-in members: shown on
//                                every page, but only in a browser on an
//                                Android phone (not inside the NorthEDM app),
//                                until they tap ✕ on that device.
const DISMISS_KEY = "ne_app_tester_dismissed";
const QUIET_PATHS = ["/android", "/login", "/signup", "/forgot-password", "/reset-password", "/auth/"];

function androidBrowser(): boolean {
  if (typeof navigator === "undefined" || !/Android/i.test(navigator.userAgent)) return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return !cap?.isNativePlatform?.();
}

export function AppTesterNudge({ sitewide = false }: { sitewide?: boolean }) {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (sitewide) {
      let dismissed = false;
      try { dismissed = localStorage.getItem(DISMISS_KEY) === "1"; } catch { /* storage unavailable */ }
      if (dismissed || !androidBrowser()) return;
    }
    fetch("/api/app-testing").then((r) => r.json()).then((x) => setShow(!!x?.show)).catch(() => {});
  }, [sitewide]);
  if (!show) return null;

  if (!sitewide) {
    return (
      <Link href="/android" className="mb-6 block rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm text-neutral-200 hover:bg-white/[0.07]">
        <span className="font-semibold">On Android? Help test the NorthEDM app.</span>{" "}
        <span className="text-neutral-400">Two taps puts you on the tester list →</span>
      </Link>
    );
  }

  if (QUIET_PATHS.some((p) => (pathname ?? "").startsWith(p))) return null;
  function dismiss() {
    setShow(false);
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* storage unavailable */ }
  }
  return (
    <div className="mx-auto mt-3 flex max-w-3xl items-center gap-2 px-3">
      <Link href="/android" className="min-w-0 flex-1 rounded-2xl border border-[#39FF14]/30 bg-[#39FF14]/[0.06] px-4 py-3 text-sm text-neutral-100 hover:bg-[#39FF14]/[0.1]">
        <span className="font-semibold">Get the NorthEDM app.</span>{" "}
        <span className="text-neutral-300">You&apos;re on Android: three steps and it&apos;s on your phone →</span>
      </Link>
      <button onClick={dismiss} aria-label="Dismiss" className="shrink-0 px-2 py-2 text-neutral-500 hover:text-white">✕</button>
    </div>
  );
}
