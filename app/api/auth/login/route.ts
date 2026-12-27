import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/coordinator";
import { USERNAME_RE } from "@/utils/username";
import { clientIp, overRateLimit, recordAttempt } from "@/utils/botSignals";

/**
 * Sign in with a USERNAME and password (owner, 2026-12-27).
 *
 * The signup form marks the username box as the account name for the phone's
 * password manager, so iPhone and Android save "username + password". The
 * sign-in page took an email only, so tapping the saved login failed.
 *
 * Supabase signs in by email, so the username is turned into its email here,
 * on the server, and the sign-in happens here too (the session cookies are set
 * on this response). The email never leaves the server: a route that answered
 * "which email is this username?" would hand every member's address to anyone
 * who asked. An email sign-in doesn't come through here at all; the page does
 * that directly, as before.
 */
const BUCKET = "login-username-fail";
const LIMIT = { max: 10, windowMs: 10 * 60 * 1000 };

// One answer for "no such username" and "wrong password".
const WRONG = "Wrong username or password. Try again, or use your email. Joined with Google? Tap Continue with Google above.";

export async function POST(req: NextRequest) {
  let body: { username?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Type your username and password." }, { status: 400 });
  }
  const username = String(body.username ?? "").trim();
  const password = String(body.password ?? "");
  if (!username || !password) {
    return NextResponse.json({ error: "Type your username and password." }, { status: 400 });
  }

  // Failed tries are what's counted: every sign-in here reaches Supabase from
  // our server's address, so its own per-address limit can't tell callers apart.
  const ip = clientIp(req.headers);
  if (await overRateLimit(BUCKET, ip, LIMIT)) {
    return NextResponse.json({ error: "Too many attempts just now. Wait a few minutes and try again." }, { status: 429 });
  }
  const wrong = async () => {
    await recordAttempt(BUCKET, ip);
    return NextResponse.json({ error: WRONG }, { status: 401 });
  };

  if (!USERNAME_RE.test(username)) return wrong();

  const admin = serviceClient();
  // `_` is a wildcard in ILIKE and is allowed in usernames: escape it, and
  // check the row really is this name. Usernames are unique ignoring case.
  const { data: rows, error: lookupError } = await admin
    .from("user_profiles")
    .select("id, username")
    .ilike("username", username.replace(/[\\%_]/g, "\\$&"))
    .limit(2);
  if (lookupError) {
    console.error("LOGIN USERNAME LOOKUP:", lookupError.message);
    return NextResponse.json({ error: "We couldn't check that just now. Try again, or sign in with your email." }, { status: 500 });
  }
  const match = (rows ?? []).find((r) => String(r.username ?? "").toLowerCase() === username.toLowerCase());
  if (!match) return wrong();

  const { data: found, error: userError } = await admin.auth.admin.getUserById(match.id as string);
  const email = found?.user?.email;
  if (userError || !email) return wrong();

  const supabase = await createClient();
  const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
  if (authError) {
    const m = authError.message;
    if (/email not confirmed|not confirmed/i.test(m)) {
      return NextResponse.json(
        { error: "Please confirm your email first — check your inbox for the link we sent. No email? Use “Trouble signing in?” below." },
        { status: 403 },
      );
    }
    if (/rate|too many/i.test(m)) {
      return NextResponse.json({ error: "Too many attempts just now. Wait a minute and try again." }, { status: 429 });
    }
    return wrong();
  }

  return NextResponse.json({ success: true });
}
