import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { PRODUCT_IMAGE_BUCKET, PRODUCT_IMAGE_KEY_RE } from "@/lib/constants";

/**
 * Streams a product photo from the private Storage bucket to a signed-in admin.
 * There is no public or signed Storage URL to leak: the request carries the
 * user's session cookie, and Storage RLS only lets admins read the bucket.
 * Keys are random per upload, so the response can be cached by the browser
 * (privately) forever; changing a photo produces a new URL.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<"/product-image/[...path]">) {
  const { path } = await ctx.params;
  const key = path.join("/");
  if (!PRODUCT_IMAGE_KEY_RE.test(key)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return new Response("Unauthorized", { status: 401 });

  const { data, error } = await supabase.storage.from(PRODUCT_IMAGE_BUCKET).download(key);
  if (error || !data) return new Response("Not found", { status: 404 });

  return new Response(data, {
    headers: {
      "Content-Type": data.type || "image/jpeg",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
