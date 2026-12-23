import { createClient as createAdminClient } from "@supabase/supabase-js";
import { brandedEmail, type EmailRow } from "@/utils/notifyEmail";

// Owner alerting: in-app notifications + email (Brevo API) + phone push (ntfy).
//
// Email goes through Brevo's transactional API (not SMTP) — serverless functions
// send from rotating IPs, which Brevo's SMTP/IP allowlisting blocks, so the API
// with a key is the reliable path. Phone alerts go through ntfy.sh (free,
// open-source push) instead of a paid SMS provider.
//
// Every channel is best-effort and independently guarded, wrapped in
// Promise.allSettled so a missing config / outage never blocks the user action
// or the other channels. In-app notifications need no extra config; the others
// activate once their env vars are set:
//
//   OWNER_ALERT_EMAIL                                  (default: cjblue27@gmail.com)
//   BREVO_API_KEY, BREVO_SENDER_EMAIL (default no-reply@northedm.com)  — email
//   NTFY_TOPIC, NTFY_SERVER (default https://ntfy.sh)  — phone push ("text")
//   NEXT_PUBLIC_SITE_URL                               — absolute links in alerts

const OWNER_EMAIL = process.env.OWNER_ALERT_EMAIL || "cjblue27@gmail.com";
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");

function admin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

// Email via Brevo's transactional API. From address must be a verified Brevo sender.
async function emailOwner(subject: string, text: string, html?: string) {
  const key = process.env.BREVO_API_KEY;
  if (!key) return;
  const senderEmail = process.env.BREVO_SENDER_EMAIL || "no-reply@northedm.com";
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "NorthEDM Alerts", email: senderEmail },
        to: [{ email: OWNER_EMAIL }],
        subject,
        textContent: text,
        ...(html ? { htmlContent: html } : {}),
      }),
    });
    if (!res.ok) console.error("owner email failed:", res.status, await res.text().catch(() => ""));
  } catch (e) {
    console.error("owner email error:", e);
  }
}

// Phone push via ntfy.sh (free, no account). Arrives on your phone like a text.
async function pushOwner(title: string, message: string, clickUrl?: string) {
  const topic = process.env.NTFY_TOPIC;
  if (!topic) return;
  const server = (process.env.NTFY_SERVER || "https://ntfy.sh").replace(/\/$/, "");
  try {
    const res = await fetch(`${server}/${topic}`, {
      method: "POST",
      headers: {
        Title: title,
        Tags: "tada",
        ...(clickUrl ? { Click: clickUrl } : {}),
      },
      body: message,
    });
    if (!res.ok) console.error("owner push failed:", res.status, await res.text().catch(() => ""));
  } catch (e) {
    console.error("owner push error:", e);
  }
}

// In-app notifications for every admin (archon/warden).
async function notifyAdminsInApp(type: string, message: string, link: string) {
  try {
    const a = admin();
    const { data: admins } = await a
      .from("user_profiles").select("id").in("role", ["archon", "warden"]);
    const rows = (admins ?? []).map((r) => ({ user_id: r.id, type, message, link }));
    if (rows.length) await a.from("notifications").insert(rows);
  } catch (e) {
    console.error("admin in-app notify error:", e);
  }
}

const APPLICATION_KINDS = {
  vendor: { label: "FestDash vendor", path: "/admin/festdash" },
  promoter: { label: "FestDash promoter", path: "/admin/festdash/promoters" },
  shop: { label: "FestDash shop", path: "/admin/vendors" },
  marketplace: { label: "vendor", path: "/admin/vendors" },
} as const;

/**
 * Fan out an application alert to the owner across every configured channel.
 * The email carries the WHOLE application (`fields`), so it can be reviewed
 * from the inbox: the one-line version sent before 2026-11-02 named the
 * applicant and nothing else, and for shop applications linked to a page that
 * couldn't approve them. `reviewPath` points at the exact card when known.
 */
export async function notifyNewApplication(opts: {
  kind: keyof typeof APPLICATION_KINDS;
  name: string;
  email: string;
  detail?: string;
  fields?: EmailRow[];
  reviewPath?: string;
}) {
  const { label, path: defaultPath } = APPLICATION_KINDS[opts.kind];
  const path = opts.reviewPath ?? defaultPath;
  const reviewUrl = SITE_URL ? `${SITE_URL}${path}` : path;

  const message = `New ${label} application from ${opts.name} (${opts.email}).`;
  const subject = `🎪 New ${label} application — ${opts.name}`;
  const rows = (opts.fields ?? []).filter(([, v]) => v != null && String(v).trim() !== "");
  const emailText =
    `${message}\n` +
    (rows.length ? `\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}\n` : "") +
    (opts.detail ? `\n${opts.detail}\n` : "") +
    `\nReview it here: ${reviewUrl}`;
  const { html } = brandedEmail({
    heading: `New ${label} application`,
    intro: message,
    rows,
    cta: { label: "Review and approve", path: reviewUrl },
    outro: opts.detail,
    footer: "Owner alert from your NorthEDM site.",
  });

  await Promise.allSettled([
    notifyAdminsInApp(`festdash_${opts.kind}_application`, message, path),
    emailOwner(subject, emailText, html),
    pushOwner(`New ${label} application`, `${opts.name} (${opts.email})`, reviewUrl),
  ]);
}

/**
 * Owner alert for a brand-new account — in-app + phone push + email. (Email was
 * previously omitted, which meant signups were easy to miss; growth is
 * high-signal, so it now emails too.) Call once per account (the caller dedupes).
 */
export async function notifyNewSignup(opts: { email: string; name?: string }) {
  const who = opts.name && opts.name !== opts.email ? `${opts.name} (${opts.email})` : opts.email;
  const path = "/admin/users";
  const reviewUrl = SITE_URL ? `${SITE_URL}${path}` : path;
  await Promise.allSettled([
    notifyAdminsInApp("user_signup", `New account signup: ${who}.`, path),
    pushOwner("New NorthEDM signup", who, reviewUrl),
    emailOwner(`👋 New NorthEDM signup — ${who}`, `A new account was just created: ${who}.\n\nSee all users: ${reviewUrl}`),
  ]);
}

/** Owner alert for a new runner registration — they stay inactive until activated. */
export async function notifyNewRunner(opts: { name: string; email?: string | null; vehicle?: string | null }) {
  const path = "/admin/festdash";
  const reviewUrl = SITE_URL ? `${SITE_URL}${path}` : path;
  const who = opts.email ? `${opts.name} (${opts.email})` : opts.name;
  const message =
    `New FestDash runner registration from ${who}${opts.vehicle ? ` — ${opts.vehicle}` : ""}. ` +
    `They stay inactive until you activate them.`;
  await Promise.allSettled([
    notifyAdminsInApp("festdash_runner_registration", message, path),
    emailOwner(`🏃 New FestDash runner — ${who}`, `${message}\n\nActivate or ignore here: ${reviewUrl}`),
    pushOwner("New FestDash runner", who, reviewUrl),
  ]);
}

/** Owner alert for a paid store order — all channels (it's high-signal: money). */
export async function notifyNewOrder(opts: { total_cents: number; email?: string | null; itemCount: number }) {
  const path = "/admin/shop/orders";
  const reviewUrl = SITE_URL ? `${SITE_URL}${path}` : path;
  const amount = `$${(opts.total_cents / 100).toFixed(2)}`;
  const who = opts.email ? ` from ${opts.email}` : "";
  const message = `New store order — ${amount}, ${opts.itemCount} item${opts.itemCount === 1 ? "" : "s"}${who}.`;
  await Promise.allSettled([
    notifyAdminsInApp("shop_order", message, path),
    emailOwner(`🛒 New NorthEDM order — ${amount}`, `${message}\n\nView it: ${reviewUrl}`),
    pushOwner("New NorthEDM order", `${amount} · ${opts.itemCount} item${opts.itemCount === 1 ? "" : "s"}`, reviewUrl),
  ]);
}

/** New Marketplace-access application — email + phone push + in-app. */
export async function notifyMarketplaceApplication(opts: { businessName: string; email?: string }) {
  const path = "/admin/marketplace";
  const reviewUrl = SITE_URL ? `${SITE_URL}${path}` : path;
  const who = opts.email ? ` (${opts.email})` : "";
  const message = `New Marketplace application: ${opts.businessName}${who}.`;
  await Promise.allSettled([
    notifyAdminsInApp("marketplace_application", message, path),
    emailOwner(`🏪 New Marketplace application — ${opts.businessName}`, `${message}\n\nReview it: ${reviewUrl}`),
    pushOwner("New Marketplace application", `${opts.businessName}${who}`, reviewUrl),
  ]);
}

/** User-submitted feedback (beta testing) — email + phone push + in-app. */
export async function notifyFeedback(opts: { message: string; category?: string; email?: string }) {
  const cat = opts.category?.trim() || "General";
  const from = opts.email?.trim() ? ` from ${opts.email.trim()}` : " (anonymous)";
  const message = `New ${cat} feedback${from}:\n\n${opts.message}`;
  const path = "/admin/users";
  const reviewUrl = SITE_URL ? `${SITE_URL}${path}` : path;
  await Promise.allSettled([
    notifyAdminsInApp("feedback", `New ${cat} feedback${from}.`, path),
    emailOwner(`💬 NorthEDM feedback — ${cat}`, message),
    pushOwner("New NorthEDM feedback", `${cat}${from}`, reviewUrl),
  ]);
}

/** A coordinator submitted their payment-bridge details (business, bank, provider) for review. */
export async function notifyBridgeSubmitted(opts: { name: string; provider: string; kind?: "coordinator" | "shop" }) {
  const path = "/admin/festdash/coordinators";
  const reviewUrl = SITE_URL ? `${SITE_URL}${path}` : path;
  const message = `${opts.name}${opts.kind === "shop" ? " (shop)" : " (coordinator)"} submitted their payment-bridge details (${opts.provider === "modempay" ? "Modem Pay" : "Waychit"}). Review them under Payment bridge intake.`;
  await Promise.allSettled([
    notifyAdminsInApp("bridge_submitted", message, path),
    emailOwner(`🌉 Payment bridge details from ${opts.name}`, `${message}\n\nReview: ${reviewUrl}`),
    pushOwner("Payment bridge details submitted", opts.name, reviewUrl),
  ]);
}

/** A wallet-payment concern (rejected with a reference, stale, or reported by a customer/shop). */
export async function notifyWalletIssue(opts: { title: string; message: string }) {
  const path = "/admin/festdash/coordinators#wallet-watch";
  const url = SITE_URL ? `${SITE_URL}${path}` : path;
  await Promise.allSettled([
    notifyAdminsInApp("wallet_watch", `${opts.title}: ${opts.message}`.slice(0, 480), path),
    emailOwner(`⚠️ ${opts.title}`, `${opts.message}\n\nWallet watch: ${url}`),
    pushOwner(opts.title, opts.message.slice(0, 180), url),
  ]);
}

/** A festival organiser submitted their festival: owner + every admin, all channels. */
export async function notifyFestivalSubmission(opts: { who: string; email?: string | null; festival: string; where: string; when: string; organization: string }) {
  const path = "/fest/approvals";
  const url = SITE_URL ? `${SITE_URL}${path}` : path;
  const who = opts.email ? `${opts.who} (${opts.email})` : opts.who;
  const message = `Festival submitted: ${opts.festival} — ${opts.where}, ${opts.when}. From ${who}, ${opts.organization}. It isn't public until you approve it.`;
  await Promise.allSettled([
    notifyAdminsInApp("festival_submission", message, path),
    emailOwner(`🎪 Festival submitted — ${opts.festival}`, `${message}\n\nApprove or decline: ${url}`),
    pushOwner("Festival submitted", `${opts.festival} — ${opts.where}`.slice(0, 180), url),
  ]);
}

/** Someone applied for the First Responder tag (owner copy; approvers get the bell from /api/rescue/apply). */
export async function notifyResponderApplication(opts: { who: string; email?: string | null; role: string; organization: string; festival: string }) {
  const path = "/rescue/approvals";
  const url = SITE_URL ? `${SITE_URL}${path}` : path;
  const who = opts.email ? `${opts.who} (${opts.email})` : opts.who;
  const message = `${who} applied to be a First Responder: ${opts.role}, ${opts.organization}, for ${opts.festival}. They can't see any Rescue request until approved.`;
  await Promise.allSettled([
    emailOwner(`✚ First Responder application — ${opts.who}`, `${message}\n\nApprove or decline: ${url}`),
    pushOwner("First Responder application", `${opts.who} — ${opts.role}, ${opts.festival}`.slice(0, 180), url),
  ]);
}

/** A Rescue request was sent (owner copy; responders are told in-app by /api/rescue). */
export async function notifyRescueRequest(opts: { title: string; message: string }) {
  const path = "/rescue/dispatch";
  const url = SITE_URL ? `${SITE_URL}${path}` : path;
  await Promise.allSettled([
    emailOwner(`🆘 ${opts.title}`, `${opts.message}\n\nDispatch console: ${url}`),
    pushOwner(opts.title, opts.message.slice(0, 180), url),
  ]);
}

/** A shopper asked the NorthEDM brand shop for an item / quantity not on sale — email + phone push + in-app. */
export async function notifyProductRequest(opts: { item: string; quantity: number; note?: string | null; who: string; path: string }) {
  const message = `${opts.who} asked for ${opts.quantity} × ${opts.item}${opts.note ? ` — "${opts.note}"` : ""}.`;
  const url = SITE_URL ? `${SITE_URL}${opts.path}` : opts.path;
  await Promise.allSettled([
    notifyAdminsInApp("product_request", message, opts.path),
    emailOwner(`🛒 Item request — ${opts.quantity} × ${opts.item}`, `${message}\n\nSee all requests: ${url}`),
    pushOwner("New item request", message, url),
  ]);
}

/** A member deleted their account, or asked to and needs the owner to finish it. */
export async function notifyAccountDeletion(opts: { who: string; email?: string | null; outcome: "deleted" | "requested"; reasons?: string[] }) {
  const who = opts.email ? `${opts.who} (${opts.email})` : opts.who;
  if (opts.outcome === "deleted") {
    await emailOwner(`Account deleted — ${opts.who}`, `${who} deleted their account from /account/delete. Their profile, posts and messages are gone; order records are kept without the account.`);
    return;
  }
  const path = "/admin/users";
  const url = SITE_URL ? `${SITE_URL}${path}` : path;
  const message = `${who} asked to delete their account. It wasn't deleted automatically because: ${(opts.reasons ?? []).join("; ") || "the deletion did not complete"}. Settle what is open, then delete the account in Admin → Users and email them.`;
  await Promise.allSettled([
    notifyAdminsInApp("account_deletion", `${opts.who} asked to delete their account`, path),
    emailOwner(`🗑 Account deletion request — ${opts.who}`, `${message}\n\n${url}`),
    pushOwner("Account deletion request", opts.who.slice(0, 180), url),
  ]);
}
