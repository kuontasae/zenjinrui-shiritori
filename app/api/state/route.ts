import { connection } from "next/server";
import { fetchState } from "@/lib/server";

export async function GET() {
  await connection(); // 常に最新のチェーン状態を返す（キャッシュしない）
  try {
    const state = await fetchState();
    return Response.json(state);
  } catch {
    return Response.json({ error: "db_unavailable" }, { status: 503 });
  }
}
