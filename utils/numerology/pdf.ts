// Server-side PDF: headless Chromium renders reportHtml.ts. On Vercel (Linux)
// the browser comes from @sparticuz/chromium 153; playwright-core 1.63.0 is the
// Playwright release built for Chromium 153 — upgrade the two together.
// PDF_CHROMIUM_PATH overrides the browser (e.g. a local Playwright Chromium).

import type { Browser } from "playwright-core";

async function launch(): Promise<Browser> {
  // Loaded here, not at the top: a missing browser file must fail this one PDF
  // with a message, not every request to the route that imports this file.
  const { chromium: playwright } = await import("playwright-core");
  const override = process.env.PDF_CHROMIUM_PATH;
  if (override) return playwright.launch({ executablePath: override, args: ["--no-sandbox"] });
  const sparticuz = (await import("@sparticuz/chromium")).default;
  return playwright.launch({
    executablePath: await sparticuz.executablePath(),
    args: sparticuz.args,
    headless: true,
  });
}

// One browser per PDF, closed afterwards. A browser kept for the next request
// was tried first: Vercel's Chromium runs with --single-process, where closing
// the page takes the browser down with it, so the second PDF on a warm
// function failed with "browser has been closed" (2026-12-27).
export async function htmlToPdf(html: string): Promise<Buffer> {
  const b = await launch();
  try {
    const page = await b.newPage();
    // No network: everything (fonts included) is inline. Block any request so
    // a stray URL in the content can't make the server fetch anything.
    await page.route("**/*", (route) => route.abort());
    await page.setContent(html, { waitUntil: "load", timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: "Letter",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="font-size:7px;color:#5b6b78;width:100%;padding:0 0.6in;display:flex;justify-content:space-between;font-family:sans-serif"><span>NorthEDM • Hebrew Birth &amp; Name Chart • for reflection, not prediction</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
      margin: { top: "0.6in", bottom: "0.75in", left: "0.6in", right: "0.6in" },
    });
    return Buffer.from(pdf);
  } finally {
    await b.close().catch(() => {});
  }
}
