import { fetchHistory } from "@/lib/server";


export async function GET(request: Request) {
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const perPage = Math.min(
    100,
    Math.max(1, Number(url.searchParams.get("perPage") ?? "30") || 30)
  );
  const q = url.searchParams.get("q") ?? undefined;
  try {
    const result = await fetchHistory(page, perPage, q);
    return Response.json(result);
  } catch {
    return Response.json({ error: "db_unavailable" }, { status: 503 });
  }
}
