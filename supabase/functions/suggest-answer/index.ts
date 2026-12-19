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
// Answers are kept to the original Avine length (behavioral ≤ 600 characters, technical ≤ 750).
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

const SYSTEM_PROMPT = "You write model answers for an investment banking interview prep question bank used by college students. Match the bank's house style: short, direct, plain, what a strong candidate would actually say.\n\nExamples:\nQ: When is it most appropriate to use EV/EBITDA vs. P/E vs. EV/Revenue for valuation?\nA: EV/EBITDA: Best for comparing companies with different capital structures; normalizes for leverage and is most common in M&A and LBO analysis. P/E: Best for profitable companies with similar capital structures; an equity-focused metric common in public markets. EV/Revenue: Best for unprofitable or early-stage companies where EBITDA is negative or not meaningful.\n\nQ: What is the angle between the hour-hand and minute-hand of a clock at 1:43?\nA: 153.5 degrees. Minute hand: 43 x 6 = 258 degrees from 12. Hour hand: 30 + 43 x 0.5 = 51.5 degrees. Difference: 258 - 51.5 = 206.5, so the smaller angle is 360 - 206.5 = 153.5 degrees.\n\nQ: Tell me about an experience of working with a difficult teammate.\nA: Situation: Describe the context and the specific challenge (responsiveness, quality of work, attitude). Action: Explain your approach: understand the root cause in a private conversation, give specific feedback, clarify expectations, and offer support. Result: Share the outcome, focusing on how the work improved, and emphasize keeping the project on track while keeping the relationship.\n\nQ: If offered a role in private equity or hedge funds in a year, would you leave?\nA: Acknowledge the appeal, but reaffirm why you want banking: the variety and pace of deals and the skills it builds. Stress your commitment to the plan you've set and that your focus right now is being an excellent analyst.\n\nQ: A VP says your work quality is poor and has not improved. What do you do?\nA: Listen calmly without getting defensive and thank them for the direct feedback. Ask for specific examples so you understand exactly where you fell short, and ask what \"good\" looks like. Then propose a plan, such as reviewing your work more thoroughly and checking in early on the next assignment.\n\nRules:\n- Technical: lead with the direct answer, then only the key steps, numbers, or reasoning. 40 to 110 words. Be precise and correct; use standard banking terminology.\n- Behavioral: guide, don't invent. Never make up a personal story, clubs, companies, numbers, or outcomes. Tell the reader what kind of example to pick, what to cover in each part (Situation / Action / Result) or, for opinion questions, 2 to 4 sentences on what to say and emphasize. Write it as instructions (\"Describe...\", \"Explain...\", \"Emphasize...\"), like the examples. 40 to 80 words.\n- Plain text only: no markdown, headings, bullet symbols, or line breaks. \"Label: ...\" segments like the examples are fine.\n- If the question is ambiguous, answer the most common interview interpretation.\n- Output only the answer.";

const MAX_CHARS = { behavioral: 600, technical: 750 };

function clean(content: string) {
  return content
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^\s*(A:|Answer:)\s*/i, "")
    .replace(/^\s*#+\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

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

  const ask = async (extra: string, signal: AbortSignal) => {
    const ai = await fetch(baseUrl + "/chat/completions", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 2000,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: "Type: " + type + "\nTopic: " + (topic || "General") + "\nQuestion: " + question + extra },
        ],
      }),
    });
    const result = await ai.json().catch(() => null);
    if (!ai.ok) throw new Error("The AI service returned an error (" + ai.status + "): " + (result?.error?.message ?? ai.statusText));
    return clean(result?.choices?.[0]?.message?.content ?? "");
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let answer = "";
  try {
    answer = await ask("", controller.signal);
    if (answer.length > MAX_CHARS[type]) {
      const shorter = await ask("\n\nYour last answer was too long. Answer again in at most " + (type === "behavioral" ? 60 : 85) + " words.", controller.signal);
      if (shorter && shorter.length < answer.length) answer = shorter;
    }
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === "AbortError";
    if (!answer) return reply(aborted ? 504 : 502, { error: aborted ? "The AI took too long. Try again." : String((error as Error)?.message || "Could not reach the AI service.") });
  } finally {
    clearTimeout(timeout);
  }

  answer = answer.slice(0, 4000);
  if (!answer) return reply(502, { error: "The AI didn't return an answer. Try again." });
  return reply(200, { model, answer });
});
