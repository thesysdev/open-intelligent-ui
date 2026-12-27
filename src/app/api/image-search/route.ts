// Photo search for the SearchImage component. Runs on the server: a custom API
// configured in Settings or .env first, then China-region engines (Baidu, 360,
// Bing China), then Wikipedia / Wikimedia Commons. Results are cached briefly.

import { searchImages } from "@/lib/image-search-service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.replace(/\s+/g, " ").trim();
  if (!q || q.length < 2 || q.length > 200) {
    return Response.json({ error: { message: "q must be 2 to 200 characters" } }, { status: 400 });
  }
  try {
    const images = await searchImages(q);
    return Response.json({ images }, { headers: { "Cache-Control": "public, max-age=600, s-maxage=1800" } });
  } catch {
    return Response.json({ error: { message: "Image search unavailable" } }, { status: 502 });
  }
}
