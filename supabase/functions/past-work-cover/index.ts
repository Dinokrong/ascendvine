// Cover image for one file on the public AIG Past Work page.
// GET ?k=<stand-in key>. The key is looked up server-side; the Drive ID never reaches the browser.
// The first request fetches Drive's thumbnail (first page, small) and saves it in the public bucket
// "past-work-covers" as <key>.jpg; later requests are sent straight to the saved image.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const BUCKET = "past-work-covers";

Deno.serve(async (req) => {
  const params = new URL(req.url).searchParams;
  const url = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ?tidy=1 removes saved covers for files no longer in the public list (e.g. members-only folders).
  // It can only delete, never reveal anything, so it's safe to leave open.
  if (params.get("tidy") === "1") {
    const { data: rows } = await db.rpc("past_work_public");
    const keep = new Set(((rows as { drive_id: string }[]) || []).map((r) => r.drive_id + ".jpg"));
    const gone: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: files } = await db.storage.from(BUCKET).list("", { limit: 1000, offset });
      if (!files?.length) break;
      gone.push(...files.map((f) => f.name).filter((n) => n.endsWith(".jpg") && !keep.has(n)));
      if (files.length < 1000) break;
    }
    if (gone.length) await db.storage.from(BUCKET).remove(gone);
    return new Response(JSON.stringify({ removed: gone.length }), { headers: { "Content-Type": "application/json" } });
  }

  const k = params.get("k") ?? "";
  if (!/^k[0-9a-f]{20}$/.test(k)) return new Response("Bad key", { status: 400 });
  const path = k + ".jpg";
  const saved = url + "/storage/v1/object/public/" + BUCKET + "/" + path;

  // Only files in the public list (not members-only folders).
  const { data: id } = await db.rpc("past_work_drive_id", { k });
  if (!id) return new Response("Not found", { status: 404 });

  // Already saved: send the browser there (cached for a day).
  const { data: list } = await db.storage.from(BUCKET).list("", { search: path, limit: 1 });
  if (list?.some((f) => f.name === path)) {
    return new Response(null, { status: 302, headers: { Location: saved, "Cache-Control": "public, max-age=86400" } });
  }

  const res = await fetch("https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w480", { redirect: "follow" });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.startsWith("image/")) return new Response("No cover", { status: 404 });
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > 2_000_000) return new Response("Too large", { status: 413 });

  await db.storage.from(BUCKET).upload(path, bytes, { contentType: type.split(";")[0], upsert: true, cacheControl: "604800" });
  return new Response(bytes, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=86400" } });
});
