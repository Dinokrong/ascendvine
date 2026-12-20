// Invites an alumnus by email. Admins only.
//
// 1. Records the email and a secret code in alumni_invites (so the database allows a non-Emory
//    address, but only for this invite).
// 2. Sends Supabase's "Invite user" email through the same sender as the verification emails.
//    Creating the invite makes the account at once: approved, with the Alumni role.
// 3. The link opens reset-password.html, where they add their name and choose a password.
//
// The email text is edited in Supabase → Authentication → Emails → "Invite user".
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const SITE = "https://ascendvine.cv";
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  let email = "";
  let origin = SITE;
  try {
    const body = await req.json();
    email = String(body?.email ?? "").trim().toLowerCase();
    const asked = String(body?.origin ?? "");
    if (asked === SITE || LOCAL.test(asked)) origin = asked;
  } catch {
    return reply(400, { error: "Send { email }." });
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
    return reply(400, { error: "Enter a valid email address." });
  }

  // Check the caller is an Admin, as themselves.
  const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: caller } = await asCaller.auth.getUser();
  const { data: isAdmin } = await asCaller.rpc("is_any_admin");
  if (!caller?.user || isAdmin !== true) return reply(403, { error: "Only Admins can invite alumni." });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Someone who already has a working account gets a role change instead of an invite.
  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (existing) {
    const { data: authUser } = await admin.auth.admin.getUserById(existing.id);
    if (authUser?.user?.email_confirmed_at) {
      return reply(409, {
        error: "This email already has an account. Find them below and change their role to Alumni.",
      });
    }
  }

  // A secret code on the invite tells the database this account came from an Admin's invite.
  const token = crypto.randomUUID();
  const hadInvite = !!(await admin.from("alumni_invites").select("email").eq("email", email).maybeSingle()).data;
  const { error: saveError } = hadInvite
    ? await admin.from("alumni_invites").update({ token }).eq("email", email)
    : await admin.from("alumni_invites").insert({ email, invited_by: caller.user.id, token });
  if (saveError) return reply(500, { error: "Could not save the invite. Try again." });

  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: origin + "/reset-password.html",
    data: { alumni_invite: token },
  });
  if (inviteError) {
    if (!hadInvite && !existing) await admin.from("alumni_invites").delete().eq("email", email);
    const text = /rate limit/i.test(inviteError.message)
      ? "The email limit was reached. Wait a bit and try again."
      : inviteError.message;
    return reply(400, { error: text });
  }

  // An unfinished Emory sign-up made before the invite: approve it as Alumni now.
  if (existing && !hadInvite) {
    await admin.from("profiles").update({ approval_status: "approved" }).eq("id", existing.id);
    const { data: current } = await admin.from("semesters").select("id").eq("is_active", true).maybeSingle();
    if (current) {
      await admin.from("semester_memberships")
        .upsert({ semester_id: current.id, user_id: existing.id, role: "alumni" }, { onConflict: "semester_id,user_id" });
    }
  }

  return reply(200, { ok: true, resent: hadInvite });
});
