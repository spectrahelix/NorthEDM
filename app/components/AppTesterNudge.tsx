"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

// A small "help test the Android app" card for new members (the welcome
// screen). Shown only when there is something to do — see utils/appTesting.ts.
export function AppTesterNudge() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    fetch("/api/app-testing").then((r) => r.json()).then((x) => setShow(!!x?.show)).catch(() => {});
  }, []);
  if (!show) return null;
  return (
    <Link href="/android" className="mb-6 block rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm text-neutral-200 hover:bg-white/[0.07]">
      <span className="font-semibold">On Android? Help test the NorthEDM app.</span>{" "}
      <span className="text-neutral-400">Two taps puts you on the tester list →</span>
    </Link>
  );
}
