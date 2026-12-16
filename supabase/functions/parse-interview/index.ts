// Reads pasted interview notes ("NY HL M&A Group First-Round (SA 2028)" + a
// list of questions) and splits them into Question Bank rows for the member to
// review. Nothing is saved here: the member checks and edits every row on the
// site before anything is added.
//
// Uses the same settings as suggest-grades (Supabase → Edge Functions → Secrets):
//   DEEPSEEK_API_KEY  (or AI_API_KEY)  the DeepInfra API key. Required.
//   AI_BASE_URL   OpenAI-compatible API address. Default: DeepInfra
//   AI_MODEL      model name. Default: zai-org/GLM-4.7-Flash
//
// Only the pasted text and the bank's topic and firm names are sent to the AI.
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

const MAX_TEXT = 12000;
const MAX_QUESTIONS = 30;

const SYSTEM_PROMPT = `You turn a student's investment banking interview notes into structured question-bank entries.

Return one JSON object:
{
  "firm": string or null,        // the bank, written out in full using the "known firms" spelling when it matches (e.g. "HL" -> "Houlihan Lokey", "GS" -> "Goldman Sachs", "MS" -> "Morgan Stanley", "JPM" -> "J.P. Morgan", "BofA" -> "Bank of America")
  "details": string or null,     // everything else about the interview, short, comma-separated, e.g. "New York, M&A group, First round, SA 2028"
  "questions": [
    {
      "question": string,        // the question as asked, cleaned up: no numbering, no "Follow-up:" prefix, fix obvious typos, keep the meaning
      "type": "technical" or "behavioral",
      "topic": string,           // pick the closest of the known topics; only if none fits, a short new topic (2-4 words, Title Case)
      "difficulty": "Basic" or "Advanced",   // Basic = standard textbook question; Advanced = multi-step, numbers, or unusual
      "follow_up_of": number or null         // if this is a follow-up, the 0-based index (in this array) of the question it follows; else null
    }
  ]
}

Rules:
- Include every question in the notes, in order, up to ${MAX_QUESTIONS}. Skip lines that aren't questions (headers like "Behavioral", "Technical", "Closing", notes about the interviewer).
- "Do you have any questions for me?" and similar closing questions are behavioral, topic "Background & Fit" unless a better known topic fits.
- Fit, motivation, "why this bank", resume and story questions are behavioral.
- Never add questions that aren't in the notes. Never include people's names.
- Output only the JSON object.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const apiKey = Deno.env.get("DEEPSEEK_API_KEY") ?? Deno.env.get("AI_API_KEY");
  if (!apiKey) return reply(500, { error: "AI reading is not set up yet." });
  const baseUrl = (Deno.env.get("AI_BASE_URL") ?? "https://api.deepinfra.com/v1/openai").replace(/\/+$/, "");
  const model = Deno.env.get("AI_MODEL") ?? "zai-org/GLM-4.7-Flash";

  let body: { text?: unknown; topics?: unknown; firms?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "Send { text, topics, firms }." });
  }
  const text = String(body.text ?? "").trim();
  if (text.length < 15) return reply(400, { error: "Paste your interview notes first." });
  if (text.length > MAX_TEXT) return reply(400, { error: "That's too long. Paste one interview at a time." });
  const list = (value: unknown) =>
    (Array.isArray(value) ? value : []).map((v) => String(v).trim().slice(0, 60)).filter(Boolean).slice(0, 300);
  const topics = list(body.topics);
  const firms = list(body.firms);

  // Only approved members can use this.
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const approved = await supabase.rpc("is_approved_user");
  if (approved.error || approved.data !== true) return reply(403, { error: "Only approved members can use this." });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  let content = "";
  try {
    const ai = await fetch(baseUrl + "/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 6000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: JSON.stringify({ known_topics: topics, known_firms: firms, notes: text }) },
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

  let parsed: { firm?: unknown; details?: unknown; questions?: unknown };
  try {
    const cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, "");
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    parsed = JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
  } catch {
    return reply(502, { error: "The AI's reply wasn't in the expected format. Try again." });
  }

  const short = (value: unknown, max: number) => {
    const s = typeof value === "string" ? value.trim() : "";
    return s ? s.slice(0, max) : null;
  };
  const mentionsFollowUps = /follow[\s-]*up|followup/i.test(text);
  const raw = Array.isArray(parsed.questions) ? parsed.questions.slice(0, MAX_QUESTIONS) : [];
  const questions = raw
    .map((q: Record<string, unknown>, i: number) => {
      const question = short(q?.question, 4000);
      if (!question || question.length < 5) return null;
      // Only a real number counts (Number(null) is 0, which would make every question a follow-up of the first),
      // and only if the notes mention follow-ups at all.
      const parent: number = typeof q?.follow_up_of === "number" && mentionsFollowUps ? Number(q.follow_up_of) : NaN;
      return {
        question,
        type: q?.type === "behavioral" ? "behavioral" : "technical",
        topic: short(q?.topic, 60) ?? "General",
        difficulty: q?.difficulty === "Advanced" ? "Advanced" : "Basic",
        follow_up_of: Number.isInteger(parent) && parent >= 0 && parent < i ? parent : null,
      };
    });

  // Re-number follow-ups after dropping empty rows.
  const kept: number[] = [];
  questions.forEach((q, i) => { if (q) kept.push(i); });
  // If the AI marked more follow-ups than the notes mention, don't trust any of them.
  const followUpsInNotes = (text.match(/follow[\s-]*up|followup/gi) || []).length;
  const followUpsClaimed = kept.filter((i) => questions[i]!.follow_up_of !== null).length;
  const trustFollowUps = followUpsClaimed <= followUpsInNotes;
  const cleanQuestions = kept.map((i) => {
    const q = questions[i]!;
    const parentIndex = q.follow_up_of === null || !trustFollowUps ? -1 : kept.indexOf(q.follow_up_of);
    return { ...q, follow_up_of: parentIndex >= 0 ? parentIndex : null };
  });

  if (!cleanQuestions.length) return reply(422, { error: "Couldn't find any questions in that text." });

  return reply(200, {
    model,
    firm: short(parsed.firm, 60),
    details: short(parsed.details, 300),
    questions: cleanQuestions,
  });
});
