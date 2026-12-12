import type { APIRoute } from "astro";
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from "astro:env/client";
import { getSecret } from "astro:env/server";
import { createClient } from "@supabase/supabase-js";
import { json, userFromRequest } from "../../lib/razorpay.server";

type Tag = { name: string; category: string };
const MAX_BYTES = 4_000_000;

/**
 * Looks at one saree photo and picks the 5 best matching tags from the existing tag list.
 * Needs ANTHROPIC_API_KEY; without it the button in the seller form simply says it is not available.
 */
export const POST: APIRoute = async ({ request }) => {
  const user = await userFromRequest(request);
  if (!user) return json({ error: "Please sign in again." }, 401);
  const key = getSecret("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "Photo suggestions are not switched on yet." }, 503);

  const body = (await request.json().catch(() => ({}))) as { image?: string };
  const path = String(body.image ?? "");
  // Only photos from our own media bucket, uploaded by this user.
  if (!path.startsWith(`${user.id}/`) || path.includes("..")) return json({ error: "Upload a photo first." }, 400);

  const sb = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: tags, error } = await sb.rpc("list_tags");
  if (error) return json({ error: "Couldn't load tags." }, 500);
  const list = tags as Tag[];
  const names = list.map((t) => t.name);

  const img = await fetch(`${PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/${path}`);
  if (!img.ok) return json({ error: "Couldn't read the photo." }, 400);
  const buf = new Uint8Array(await img.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) return json({ error: "Photo is too large for suggestions." }, 400);
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  const mediaType = /png/i.test(img.headers.get("content-type") ?? "") ? "image/png" : /webp/i.test(path) ? "image/webp" : "image/jpeg";

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-haiku-5-5",
      max_tokens: 200,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: btoa(bin) } },
            {
              type: "text",
              text: `This is a photo of an Indian saree for an online listing. Choose the 5 tags that best describe it, using ONLY names from this list (exact spelling):\n${names.join(", ")}\n\nPrefer: fabric, weave/region, zari or work, occasion. Do not guess weave or region unless the photo makes it fairly clear. Reply with a JSON array of exactly 5 strings and nothing else.`,
            },
          ],
        },
      ],
    }),
  });
  if (!r.ok) return json({ error: "Suggestions are busy. Please pick tags yourself." }, 502);
  const out = (await r.json()) as { content?: { type: string; text?: string }[] };
  const text = out.content?.find((c) => c.type === "text")?.text ?? "";
  let picked: string[] = [];
  try {
    picked = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  } catch {
    /* fall through */
  }
  const lower = new Map(names.map((n) => [n.toLowerCase(), n]));
  const clean = [...new Set(picked.map((p) => lower.get(String(p).toLowerCase())).filter(Boolean) as string[])].slice(0, 5);
  return json({ tags: clean });
};
