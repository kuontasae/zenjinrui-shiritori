import { getSupabase, isSupabaseConfigured } from "./supabase";
import * as demo from "./store";
import { lastKana } from "./kana";
import type { ChainState, SubmitResult, WordRecord } from "./types";

// APIルートの実装を「Supabaseモード / ローカルデモモード」で切り替える層。
// クライアントは常に同じAPIを使う。

export const mode = isSupabaseConfigured ? "supabase" : "demo";

function rowToWord(r: Record<string, unknown>): WordRecord {
  return {
    id: Number(r.id),
    reading: String(r.reading),
    displayName: String(r.display_name),
    anonId: String(r.anon_id),
    prevWordId: r.prev_word_id == null ? null : Number(r.prev_word_id),
    position: Number(r.position ?? r.id),
    createdAt: String(r.created_at),
  };
}

export async function fetchState(): Promise<ChainState & { mode: string }> {
  const sb = getSupabase();
  if (!sb) return { ...demo.getState(), mode };
  const { data: st, error: stError } = await sb
    .from("chain_state")
    .select("*")
    .eq("id", 1)
    .single();
  // DBに接続できない時に「空のチェーン（0回）」に見せない。エラーとして扱う
  if (stError) throw new Error(`chain_state query failed: ${stError.message}`);
  let head: WordRecord | null = null;
  if (st?.current_word_id) {
    const { data: w, error: wError } = await sb
      .from("words")
      .select("*")
      .eq("id", st.current_word_id)
      .single();
    if (wError) throw new Error(`words query failed: ${wError.message}`);
    if (w) head = rowToWord(w);
  }
  return {
    version: Number(st?.version ?? 0),
    head,
    nextKana: head ? lastKana(head.reading) : "し",
    mode,
  };
}

export async function fetchHistory(page: number, perPage: number, q?: string) {
  const sb = getSupabase();
  if (!sb) return demo.getHistory(page, perPage, q);
  let query = sb
    .from("words")
    .select("*", { count: "exact" })
    .order("id", { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);
  if (q) query = query.ilike("reading", `%${q}%`);
  const { data, count, error } = await query;
  if (error) throw new Error(`history query failed: ${error.message}`);
  return {
    items: (data ?? []).map(rowToWord),
    total: count ?? 0,
    page,
    perPage,
  };
}

export async function fetchMine(anonId: string) {
  const sb = getSupabase();
  if (!sb) return demo.getMine(anonId);
  const { data, error } = await sb
    .from("words")
    .select("*")
    .eq("anon_id", anonId)
    .order("id", { ascending: false });
  if (error) throw new Error(`mine query failed: ${error.message}`);
  return (data ?? []).map(rowToWord);
}

export async function submit(input: {
  rawWord: string;
  displayName: string;
  anonId: string;
  baseVersion: number;
}): Promise<SubmitResult> {
  const sb = getSupabase();
  if (!sb) return demo.submitWord(input);
  const { data, error } = await sb.rpc("submit_word", {
    p_raw_word: input.rawWord,
    p_display_name: input.displayName,
    p_anon_id: input.anonId,
    p_base_version: input.baseVersion,
  });
  if (error) {
    return {
      ok: false,
      code: "NOT_IN_DICT",
      message: "サーバーに接続できませんでした。少し待ってからもう一度試してね",
    };
  }
  return data as SubmitResult;
}
