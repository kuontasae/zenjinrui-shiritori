import { fetchMine } from "@/lib/server";


export async function GET(request: Request) {
  const url = new URL(request.url);
  const anonId = url.searchParams.get("anonId") ?? "";
  if (!anonId) return Response.json({ items: [] });
  const items = await fetchMine(anonId);
  return Response.json({ items });
}
