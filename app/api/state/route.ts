import { connection } from "next/server";
import { fetchState } from "@/lib/server";

export async function GET() {
  await connection(); // 常に最新のチェーン状態を返す（キャッシュしない）
  const state = await fetchState();
  return Response.json(state);
}
