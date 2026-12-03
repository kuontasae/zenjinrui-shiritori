// しりとりの文字ルール（確定仕様）
// - カタカナはひらがなに正規化する
// - 長音「ー」は直前のかなに戻す（コーヒー → 最後のかなは「ひ」）
// - 小さいかな（ゃゅょ等）は大きいかな（やゆよ等）に繰り上げて判定する
// - 濁点・半濁点はそのまま（りんご → 「ご」）

const SMALL_TO_BIG: Record<string, string> = {
  ぁ: "あ",
  ぃ: "い",
  ぅ: "う",
  ぇ: "え",
  ぉ: "お",
  ゃ: "や",
  ゅ: "ゆ",
  ょ: "よ",
  っ: "つ",
  ゎ: "わ",
  ゕ: "か",
  ゖ: "け",
};

/** カタカナ→ひらがな変換＋空白除去などの正規化 */
export function normalizeReading(input: string): string {
  const trimmed = input.trim().replace(/\s+/g, "");
  let out = "";
  for (const ch of trimmed) {
    const code = ch.codePointAt(0)!;
    // カタカナ ァ(0x30A1)〜ヶ(0x30F6) → ひらがな（0x60 引く）。ー(0x30FC) はそのまま。
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCodePoint(code - 0x60);
    } else {
      out += ch;
    }
  }
  return out;
}

/** ひらがな・長音のみで構成されているか */
export function isKanaOnly(s: string): boolean {
  return /^[ぁ-ゖー]+$/.test(s);
}

function promote(ch: string): string {
  return SMALL_TO_BIG[ch] ?? ch;
}

/** 言葉の最初の判定かな（小さいかなは繰り上げ） */
export function firstKana(reading: string): string {
  if (!reading) return "";
  return promote(reading[0]);
}

/**
 * 言葉の最後の判定かな。
 * 末尾の「ー」は直前のかなに戻して判定する（コーヒー→ひ、スープ→ぷ）。
 * 末尾の小さいかなは繰り上げる。
 */
export function lastKana(reading: string): string {
  if (!reading) return "";
  let i = reading.length - 1;
  while (i >= 0 && reading[i] === "ー") i--;
  if (i < 0) return "";
  return promote(reading[i]);
}

/** 「ん」で終わるか（ー処理後の実効判定ではなく、素の末尾＋ー戻しで判定） */
export function endsWithN(reading: string): boolean {
  return lastKana(reading) === "ん";
}
