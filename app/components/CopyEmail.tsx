"use client";

import { useState } from "react";

// A member's email with a one-tap Copy button. Admin screens only
// (/admin/users and the admin-only line on a member's profile): an email
// never reaches a page an ordinary member can see.
export function CopyEmail({ email, className = "" }: { email: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(email);
      ok = true;
    } catch {
      // Older or in-app browsers without the clipboard API.
      const ta = document.createElement("textarea");
      ta.value = email;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      document.body.removeChild(ta);
    }
    setState(ok ? "copied" : "failed");
    setTimeout(() => setState("idle"), 1800);
  }

  return (
    <span className={`inline-flex max-w-full flex-wrap items-center gap-2 ${className}`}>
      <span className="break-all select-all">{email}</span>
      <button type="button" onClick={copy} aria-label={`Copy ${email}`}
        className="shrink-0 rounded-lg border border-white/15 px-2.5 py-1 font-dm-mono text-[11px] text-neutral-200 transition hover:bg-white/5">
        {state === "copied" ? "Copied ✓" : state === "failed" ? "Couldn't copy" : "Copy email"}
      </button>
    </span>
  );
}
