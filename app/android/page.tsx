import type { Metadata } from "next";
import Link from "next/link";
import { serviceClient } from "@/utils/coordinator";
import { loadAppTesting } from "@/utils/appTesting";

export const metadata: Metadata = {
  title: "NorthEDM for Android — become a tester | NorthEDM",
  description: "Help launch the NorthEDM Android app: join the tester group, then get the app from Google Play.",
};

// Reads the owner's settings on each visit, so the steps change the moment the
// group is set or the test goes live.
export const dynamic = "force-dynamic";

const btn = "inline-block rounded-2xl px-5 py-3 text-sm font-semibold text-black transition hover:opacity-90 active:scale-95";
const grad = { background: "linear-gradient(90deg, #39FF14 0%, #00D4FF 100%)" };

export default async function AndroidTestersPage() {
  const t = await loadAppTesting(serviceClient());
  let n = 0;
  return (
    <main className="min-h-screen px-4 py-10 text-neutral-100 sm:px-6 sm:py-14">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-sm text-neutral-400 hover:text-neutral-200">← NorthEDM</Link>
        <h1 className="mt-3 text-3xl font-semibold sm:text-4xl">NorthEDM for Android</h1>
        <p className="mt-4 leading-7 text-neutral-300">
          The app is in testing on Google Play. Google asks for at least 12 people to stay in the test for 14 days before
          it can go public, so every tester counts.
        </p>

        {!t.show && (
          <p className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-neutral-300">
            The app is with Google for review. Check back soon.
          </p>
        )}

        {t.show && (
          <ol className="mt-8 space-y-4">
            {t.groupUrl && (
              <li className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <p className="font-dm-mono text-xs uppercase tracking-[0.2em] text-neutral-400">Step {++n}</p>
                <h2 className="mt-1 text-xl font-semibold">Join the tester group</h2>
                <p className="mt-2 text-sm leading-6 text-neutral-300">
                  Joining the group is what puts you on the tester list. Use the Google account that is on your Android
                  phone, and tap <strong>Join group</strong>.
                </p>
                <a href={t.groupUrl} target="_blank" rel="noopener noreferrer" className={`${btn} mt-4`} style={grad}>Join the tester group →</a>
              </li>
            )}
            <li className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <p className="font-dm-mono text-xs uppercase tracking-[0.2em] text-neutral-400">Step {++n}</p>
              <h2 className="mt-1 text-xl font-semibold">Become a tester</h2>
              {t.live ? (
                <>
                  <p className="mt-2 text-sm leading-6 text-neutral-300">
                    Open Google&apos;s tester page{t.groupUrl ? " with the same Google account" : ""} and tap <strong>Become a tester</strong>.
                  </p>
                  <a href={t.joinLink} target="_blank" rel="noopener noreferrer" className={`${btn} mt-4`} style={grad}>Become a tester →</a>
                </>
              ) : (
                <p className="mt-2 text-sm leading-6 text-neutral-300">
                  This step opens when Google approves the test. Join the group now and you are on the list; come back to
                  this page for the link.
                </p>
              )}
            </li>
            <li className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <p className="font-dm-mono text-xs uppercase tracking-[0.2em] text-neutral-400">Step {++n}</p>
              <h2 className="mt-1 text-xl font-semibold">Install it and stay in for 14 days</h2>
              <p className="mt-2 text-sm leading-6 text-neutral-300">
                Once you are a tester, Google Play lets you install the app. Keep it installed and open it now and
                then for two weeks.
              </p>
              {t.live && (
                <a href={t.testerLink} target="_blank" rel="noopener noreferrer" className={`${btn} mt-4`} style={grad}>Open on Google Play →</a>
              )}
            </li>
          </ol>
        )}

        {t.show && (
          <p className="mt-6 text-sm leading-6 text-neutral-500">
            No Android phone? Joining still helps: do the steps in any browser, signed in to your Google account.
            If Google Play says the app isn&apos;t available, check that you are signed in with the Google account that
            joined{t.groupUrl ? " the group" : ""}. Opened this from Messenger, Facebook or Instagram? Their built-in
            browser isn&apos;t signed in to Google: use its menu to open this page in Chrome first.
          </p>
        )}
      </div>
    </main>
  );
}
