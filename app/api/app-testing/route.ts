import { NextResponse } from "next/server";
import { serviceClient } from "@/utils/coordinator";
import { loadAppTesting } from "@/utils/appTesting";

// What the site may show about the Android test (utils/appTesting.ts): the
// group to join and whether the tester link works yet. Nothing private.
export const dynamic = "force-dynamic";

export async function GET() {
  const t = await loadAppTesting(serviceClient());
  return NextResponse.json({ show: t.show, live: t.live, groupUrl: t.groupUrl, testerLink: t.live ? t.testerLink : null });
}
