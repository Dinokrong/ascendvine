// "Is this already in the Question Bank?" by meaning, not just matching words.
// Uses Supabase's built-in gte-small model: runs inside this project, no outside AI service, no tokens.
//
// POST { text }            -> { matches: [{ id, score }] }   (approved members)
// Each call also fills in a few questions whose meaning isn't worked out yet (new or edited ones).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any
const model = new (globalThis as any).Supabase.ai.Session("gte-small");
const embed = async (text: string) =>
  (await model.run(text.slice(0, 2000), { mean_pool: true, normalize: true })) as number[];

// deno-lint-ignore no-explicit-any
async function fillMissing(db: any, limit: number) {
  const { data } = await db.from("question_bank").select("id, question").is("embedding", null).eq("active", true).limit(limit);
  for (const row of data ?? []) {
    const vector = await embed(row.question);
    await db.from("question_bank").update({ embedding: JSON.stringify(vector) }).eq("id", row.id);
  }
  return (data ?? []).length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }

  const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const approved = await user.rpc("is_approved_user");
  if (approved.error || approved.data !== true) return reply(403, { error: "Only approved members can use this." });

  const text = String(body.text ?? "").trim();
  if (text.length < 8) return reply(400, { error: "Write out the question first." });
  if (text.length > 4000) return reply(400, { error: "That question is too long." });
  const count = Math.min(Math.max(Number(body.count) || 3, 1), 10);
  const minScore = Math.min(Math.max(Number(body.min_score) || 0.93, 0.7), 0.99);

  await fillMissing(db, 5); // keep new/edited questions searchable
  const vector = await embed(text);
  const { data, error } = await db.rpc("match_similar_questions", {
    query_embedding: JSON.stringify(vector), match_count: count, min_score: minScore,
  });
  if (error) return reply(500, { error: error.message });
  return reply(200, { matches: data ?? [] });
});
