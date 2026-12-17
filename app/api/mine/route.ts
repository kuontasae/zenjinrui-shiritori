import { fetchMine } from "@/lib/server";


export async function GET(request: Request) {
  const url = new URL(request.url);
  const anonId = url.searchParams.get("anonId") ?? "";
  if (!anonId) return Response.json({ items: [] });
  try {
    const items = await fetchMine(anonId);
    return Response.json({ items });
  } catch {
    return Response.json({ error: "db_unavailable" }, { status: 503 });
  }
}
