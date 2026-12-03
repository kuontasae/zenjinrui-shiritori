import { endsWithN, firstKana, isKanaOnly, lastKana, normalizeReading } from "./kana";
import { isInDictionary, isNgWord } from "./dictionary";
import type { ChainState, SubmitResult, WordRecord } from "./types";

// ローカルデモモード用のインメモリストア。
// 本番の Supabase RPC (submit_word) と「同じ判定順序・同じエラー」を実装している。
// プロセス再起動でリセットされる（デモ用）。

interface Store {
  words: WordRecord[];
  rejectedLog: { reading: string; code: string; at: string }[];
}

const SEED: { reading: string; displayName: string }[] = [
  { reading: "しりとり", displayName: "名無しの人類" },
  { reading: "りす", displayName: "たろう" },
  { reading: "すいか", displayName: "名無しの人類" },
  { reading: "かめら", displayName: "みかん" },
  { reading: "らくだ", displayName: "名無しの人類" },
  { reading: "だんご", displayName: "たろう" },
  { reading: "ごりら", displayName: "名無しの人類" },
  { reading: "らっぱ", displayName: "みかん" },
  { reading: "ぱんつ", displayName: "名無しの人類" },
  { reading: "つき", displayName: "たろう" },
  { reading: "きつね", displayName: "名無しの人類" },
  { reading: "ねこ", displayName: "みかん" },
  { reading: "こおり", displayName: "名無しの人類" },
  { reading: "りんご", displayName: "たろう" },
];

function createStore(): Store {
  const words: WordRecord[] = SEED.map((s, i) => ({
    id: i + 1,
    reading: s.reading,
    displayName: s.displayName,
    anonId: "seed",
    prevWordId: i === 0 ? null : i,
    position: i + 1,
    createdAt: new Date(Date.now() - (SEED.length - i) * 60000).toISOString(),
  }));
  return { words, rejectedLog: [] };
}

const g = globalThis as unknown as { __shiritoriStore?: Store };
function store(): Store {
  if (!g.__shiritoriStore) g.__shiritoriStore = createStore();
  return g.__shiritoriStore;
}

export function getState(): ChainState {
  const s = store();
  const head = s.words[s.words.length - 1] ?? null;
  return {
    version: s.words.length,
    head,
    nextKana: head ? lastKana(head.reading) : "し",
  };
}

export function getHistory(page: number, perPage: number, q?: string) {
  const s = store();
  let list = [...s.words].reverse();
  if (q) {
    const nq = normalizeReading(q);
    list = list.filter((w) => w.reading.includes(nq));
  }
  const total = list.length;
  const items = list.slice((page - 1) * perPage, page * perPage);
  return { items, total, page, perPage };
}

export function getMine(anonId: string): WordRecord[] {
  return store().words.filter((w) => w.anonId === anonId).reverse();
}

export function getRejectedLog() {
  return store().rejectedLog;
}

function fail(
  s: Store,
  reading: string,
  result: Extract<SubmitResult, { ok: false }>
): SubmitResult {
  s.rejectedLog.push({ reading, code: result.code, at: new Date().toISOString() });
  return result;
}

/** 本番RPCと同一仕様の投稿判定（デモモード用） */
export function submitWord(input: {
  rawWord: string;
  displayName: string;
  anonId: string;
  baseVersion: number;
}): SubmitResult {
  const s = store();
  const reading = normalizeReading(input.rawWord ?? "");
  const displayName = (input.displayName ?? "").trim() || "名無しの人類";
  const head = s.words[s.words.length - 1] ?? null;
  const version = s.words.length;

  if (!reading) {
    return fail(s, reading, { ok: false, code: "EMPTY", message: "言葉を入力してね" });
  }
  // かなのみ（漢字・英字などは不可）
  if (!isKanaOnly(reading)) {
    return fail(s, reading, {
      ok: false,
      code: "NOT_KANA",
      message: "漢字は使えません。読み（かな）で入力してね",
    });
  }
  // 先越されチェック（楽観ロック）: 自分が見ていたバージョンと現在のバージョンが違う
  if (input.baseVersion !== version) {
    const winner = head;
    const stillUsable = winner
      ? firstKana(reading) === lastKana(winner.reading) &&
        !endsWithN(reading) &&
        !s.words.some((w) => w.reading === reading) &&
        isInDictionary(reading) &&
        !isNgWord(reading)
      : false;
    return fail(s, reading, {
      ok: false,
      code: "STALE_VERSION",
      message: winner
        ? `先に${winner.displayName}さんが『${winner.reading}』で繋ぎました`
        : "先に他の人が繋ぎました",
      winner: winner
        ? { reading: winner.reading, displayName: winner.displayName }
        : undefined,
      stillUsable,
      newHead: winner?.reading,
      newNextKana: winner ? lastKana(winner.reading) : undefined,
    });
  }
  // 同じ人の連続投稿は禁止
  if (head && head.anonId === input.anonId && input.anonId !== "") {
    return fail(s, reading, {
      ok: false,
      code: "CONSECUTIVE",
      message: "同じ人は連続で繋げられません。誰かが繋ぐのを待ってね",
    });
  }
  // 最初のかな
  if (head && firstKana(reading) !== lastKana(head.reading)) {
    return fail(s, reading, {
      ok: false,
      code: "BAD_START",
      message: `『${lastKana(head.reading)}』から始まる言葉じゃないと繋げられないよ（今は ${head.reading} の次）`,
    });
  }
  // 「ん」終わり
  if (endsWithN(reading)) {
    return fail(s, reading, {
      ok: false,
      code: "END_N",
      message: "『ん』で終わる言葉は使えません。しりとりが終わっちゃう",
    });
  }
  // 使用済み
  if (s.words.some((w) => w.reading === reading)) {
    return fail(s, reading, {
      ok: false,
      code: "ALREADY_USED",
      message: `『${reading}』はもう使われています`,
    });
  }
  // モデレーションNG（辞書の有効性とは別）
  if (isNgWord(reading)) {
    return fail(s, reading, {
      ok: false,
      code: "NG_WORD",
      message: "その言葉は使えません",
    });
  }
  // 辞書チェック
  if (!isInDictionary(reading)) {
    return fail(s, reading, {
      ok: false,
      code: "NOT_IN_DICT",
      message: `『${reading}』は辞書に載っていない言葉です`,
    });
  }

  const word: WordRecord = {
    id: version + 1,
    reading,
    displayName,
    anonId: input.anonId,
    prevWordId: head ? head.id : null,
    position: version + 1,
    createdAt: new Date().toISOString(),
  };
  s.words.push(word);
  return { ok: true, word, version: word.id };
}
