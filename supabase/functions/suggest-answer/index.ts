// Drafts an answer for a question a member is adding to the Question Bank.
// Nothing is saved here; the draft fills the Answer box and the member can
// edit it before adding the question.
//
// Uses the same settings as suggest-grades (Supabase → Edge Functions → Secrets):
//   DEEPSEEK_API_KEY  (or AI_API_KEY)  the DeepInfra API key. Required.
//   AI_BASE_URL   OpenAI-compatible API address. Default: DeepInfra
//   AI_MODEL      model name. Default: zai-org/GLM-4.7-Flash
//
// Only the question, topic, and type are sent to the AI. No names or emails.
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

const SYSTEM_PROMPT = `You write model answers for an investment banking interview prep question bank used by college students.

Write the answer a strong candidate would give out loud in an interview:
- Technical questions: lead with the direct answer, then the key steps, numbers, or reasoning. Be precise and correct; use standard banking terminology.
- Behavioral questions: give a short structure for a strong answer (for example Situation, Task, Action, Result) and what interviewers listen for, not a made-up personal story.
- 60 to 180 words. Plain text only: no markdown, headings, or bullet symbols. Short paragraphs are fine.
- If the question is ambiguous, answer the most common interview interpretation.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const apiKey = Deno.env.get("DEEPSEEK_API_KEY") ?? Deno.env.get("AI_API_KEY");
  if (!apiKey) return reply(500, { error: "AI answers are not set up yet." });
  const baseUrl = (Deno.env.get("AI_BASE_URL") ?? "https://api.deepinfra.com/v1/openai").replace(/\/+$/, "");
  const model = Deno.env.get("AI_MODEL") ?? "zai-org/GLM-4.7-Flash";

  let body: { question?: unknown; topic?: unknown; type?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "Send { question, topic, type }." });
  }
  const question = String(body.question ?? "").trim();
  const topic = String(body.topic ?? "").trim().slice(0, 60);
  const type = body.type === "behavioral" ? "behavioral" : "technical";
  if (question.length < 10) return reply(400, { error: "Write out the full question first." });
  if (question.length > 4000) return reply(400, { error: "That question is too long." });

  // Only approved members can use this.
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const approved = await supabase.rpc("is_approved_user");
  if (approved.error || approved.data !== true) return reply(403, { error: "Only approved members can use AI answers." });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let content = "";
  try {
    const ai = await fetch(baseUrl + "/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 1200,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: "Type: " + type + "\nTopic: " + (topic || "General") + "\nQuestion: " + question },
        ],
      }),
    });
    const result = await ai.json().catch(() => null);
    if (!ai.ok) {
      const detail = result?.error?.message ?? ai.statusText;
      return reply(502, { error: "The AI service returned an error (" + ai.status + "): " + detail });
    }
    content = result?.choices?.[0]?.message?.content ?? "";
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === "AbortError";
    return reply(504, { error: aborted ? "The AI took too long. Try again." : "Could not reach the AI service." });
  } finally {
    clearTimeout(timeout);
  }

  // Drop any thinking block and markdown symbols the model adds anyway.
  const answer = content
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^\s*#+\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "")
    .trim()
    .slice(0, 4000);
  if (!answer) return reply(502, { error: "The AI didn't return an answer. Try again." });

  return reply(200, { model, answer });
});
