import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { buildReport, ReportInputError, type BirthChartInput, type Report } from "@/utils/numerology/report";
import { GematriaInputError } from "@/utils/numerology/gematria";
import { reportToHtml, pdfFilename } from "@/utils/numerology/reportHtml";
import { htmlToPdf } from "@/utils/numerology/pdf";
import { chartKeyOf, chartPdfStatus, chartPdfToken, chartPdfTokenOk, loadChartPdfSettings, takeChartPdf } from "@/utils/chartPdf";
import { clientIp, overRateLimit, recordAttempt } from "@/utils/botSignals";

/**
 * The birth chart as a real PDF file (owner, 2026-12-27).
 *
 * "Download PDF" used to open the browser's print window. On a phone that is
 * not a download: an iPhone shows a print sheet with no "Save as PDF", and
 * inside an app's built-in browser nothing happens at all. This route builds
 * the same report the page shows and returns it as a file.
 *
 * The chart is rebuilt here from the entries, never from HTML sent by the
 * browser. Nothing is stored or logged.
 *
 * PDF pricing (utils/chartPdf.ts) is enforced here: while the owner's switch
 * is on, the PDF is taken (free first, then a paid one) only after the file
 * has been made, so a failure never costs anyone a PDF. The answer carries a
 * pass for the same chart, so saving it again is not charged again.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 20_000;
const BUCKET = "chart-pdf";
const LIMIT = { max: 20, windowMs: 10 * 60 * 1000 };

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "Request too large." }, { status: 413 });
  let body: { input?: BirthChartInput; token?: string };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!body?.input || typeof body.input !== "object") {
    return NextResponse.json({ error: "Calculate the chart first." }, { status: 400 });
  }

  // Making a PDF starts a browser on the server: the costly step on this site.
  const ip = clientIp(req.headers);
  if (await overRateLimit(BUCKET, ip, LIMIT)) {
    return NextResponse.json({ error: "That's a lot of PDFs in a few minutes. Wait a little and try again." }, { status: 429 });
  }

  let report: Report;
  try {
    report = buildReport(body.input);
  } catch (e) {
    if (e instanceof ReportInputError || e instanceof GematriaInputError || e instanceof RangeError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    console.error("chart pdf: build failed:", (e as Error).message);
    return NextResponse.json({ error: "The chart could not be built. Calculate it again, then try the PDF." }, { status: 500 });
  }

  const admin = serviceClient();
  const settings = await loadChartPdfSettings(admin);
  let userId: string | null = null;
  let key = "";
  let alreadyTaken = false;
  if (settings.enabled) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in to download your PDF. Your first one is free.", signIn: true }, { status: 401 });
    userId = user.id;
    key = chartKeyOf(body.input);
    alreadyTaken = chartPdfTokenOk(body.token, userId, key);
    if (!alreadyTaken) {
      const s = await chartPdfStatus(admin, userId);
      if (!s.exempt && !s.firstFree && s.credits < 1) {
        return NextResponse.json({ needPayment: true, priceCents: settings.priceCents }, { status: 402 });
      }
    }
  }

  let pdf: Buffer;
  try {
    pdf = await htmlToPdf(reportToHtml(report));
  } catch (e) {
    console.error("chart pdf: render failed:", (e as Error).message);
    return NextResponse.json({ error: "The PDF could not be made just now. Nothing was used or charged. Try again in a moment." }, { status: 500 });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${pdfFilename(report.displayName)}"`,
    "Content-Length": String(pdf.length),
    "Cache-Control": "no-store",
  };
  if (settings.enabled && userId) {
    if (!alreadyTaken) {
      const taken = await takeChartPdf(admin, userId);
      if (!taken.allowed) return NextResponse.json({ needPayment: true, priceCents: settings.priceCents }, { status: 402 });
    }
    const pass = chartPdfToken(userId, key);
    if (pass) headers["X-Chart-Pdf-Token"] = pass;
  }

  await recordAttempt(BUCKET, ip);
  return new Response(new Uint8Array(pdf), { status: 200, headers });
}
