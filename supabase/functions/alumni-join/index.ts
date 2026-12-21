// Turns an alumni invite code into a fresh sign-in link, for 48 hours after the invite was sent.
// Supabase's own email links expire after at most 24 hours, so the invite email links to
// ascendvine.cv/join.html?code=..., which calls this. Works only until they've set up their account.
// POST { code } -> { url } (open it to set name and password) or { error, reason }.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SITE = "https://ascendvine.cv";
const HOURS = 48;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  let code = "";
  try { code = String((await req.json())?.code ?? ""); } catch { /* bad body */ }
  if (!/^[0-9a-f-]{36}$/i.test(code)) return reply(400, { reason: "invalid", error: "This invite link isn't valid." });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: invite } = await db.from("alumni_invites").select("email, sent_at").eq("token", code).maybeSingle();
  if (!invite) return reply(404, { reason: "invalid", error: "This invite link isn't valid. Ask an Admin to send a new one." });
  if (Date.now() - Date.parse(invite.sent_at) > HOURS * 3600 * 1000) {
    return reply(410, { reason: "expired", error: "This invite expired (links last 48 hours). Ask an Admin to resend it." });
  }

  const { data: profile } = await db.from("profiles").select("id, first_name, last_name").eq("email", invite.email).maybeSingle();
  if (!profile) return reply(404, { reason: "invalid", error: "This invite was cancelled. Ask an Admin to send a new one." });
  if ((profile.first_name || "").trim() || (profile.last_name || "").trim()) {
    return reply(409, { reason: "joined", error: "You've already set up your account. Sign in instead." });
  }

  // Not set up yet: a fresh invite link, or a password link if they opened an earlier one but didn't finish.
  const { data: user } = await db.auth.admin.getUserById(profile.id);
  const type = user?.user?.email_confirmed_at ? "recovery" : "invite";
  const { data: link, error } = await db.auth.admin.generateLink({
    type, email: invite.email, options: { redirectTo: SITE + "/reset-password.html" },
  } as Parameters<typeof db.auth.admin.generateLink>[0]);
  if (error || !link?.properties?.action_link) return reply(500, { error: "Couldn't open your invite. Try again in a minute." });

  return reply(200, { url: link.properties.action_link });
});
