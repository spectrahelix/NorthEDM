import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Android app testing (owner, 2026-12-12). Server only.
 *
 * Google Play's closed test needs testers on a list. Play's API can only
 * manage that list as Google Groups, never as single emails, so the list is
 * ONE Google Group that anyone can join by themselves: joining the group is
 * what puts a person on the tester list, with nothing for the owner to do.
 *
 *   app_tester_group  — the group's email (name@googlegroups.com). Blank = no
 *                       join step.
 *   app_testing_live  — true once Google has approved the test and the tester
 *                       link works. Off = the link is not shown anywhere
 *                       (a dead "App not available" page was shown before).
 *
 * Both are set on /admin/festdash/coordinators. /android is the one page that
 * walks a person through it; the home banner and the welcome nudge link there.
 */
export const APP_PACKAGE = "com.northedm.app";
// Play Console gives two links for the closed test. JOIN_LINK ("Join on the
// web") asks a signed-out person to sign in, then offers "Become a tester".
// TESTER_LINK ("Join on Android", owner 2026-12-12) is the store page: it
// answers "not found" to anyone signed out, e.g. inside Messenger's browser.
export const JOIN_LINK = `https://play.google.com/apps/testing/${APP_PACKAGE}`;
export const TESTER_LINK = `https://play.google.com/store/apps/details?id=${APP_PACKAGE}`;
export const GROUP_RE = /^[a-z0-9][a-z0-9._-]*@googlegroups\.com$/i;

export type AppTesting = { groupEmail: string | null; groupUrl: string | null; live: boolean; joinLink: string; testerLink: string; show: boolean };

export async function loadAppTesting(admin: SupabaseClient): Promise<AppTesting> {
  const { data } = await admin.from("coordinator_program_settings").select("app_tester_group, app_testing_live").eq("id", 1).maybeSingle();
  const raw = String(data?.app_tester_group ?? "").trim().toLowerCase();
  const groupEmail = GROUP_RE.test(raw) ? raw : null;
  const groupUrl = groupEmail ? `https://groups.google.com/g/${groupEmail.split("@")[0]}` : null;
  const live = data?.app_testing_live === true;
  return { groupEmail, groupUrl, live, joinLink: JOIN_LINK, testerLink: TESTER_LINK, show: !!groupUrl || live };
}
