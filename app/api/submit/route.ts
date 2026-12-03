import { submit } from "@/lib/server";


export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { ok: false, code: "EMPTY", message: "リクエストが不正です" },
      { status: 400 }
    );
  }
  const result = await submit({
    rawWord: String(body.word ?? ""),
    displayName: String(body.displayName ?? ""),
    anonId: String(body.anonId ?? ""),
    baseVersion: Number(body.baseVersion ?? -1),
  });
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
