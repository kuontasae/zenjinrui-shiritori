export interface WordRecord {
  id: number;
  reading: string;
  displayName: string;
  anonId: string;
  prevWordId: number | null;
  position: number; // チェーンの何番目か（表示用 #N）
  createdAt: string;
}

export interface ChainState {
  version: number; // = 繋がった言葉の総数（#N の N）
  head: WordRecord | null;
  nextKana: string;
}

export type SubmitErrorCode =
  | "EMPTY"
  | "NOT_KANA" // 漢字・英字など、かな以外が含まれている
  | "STALE_VERSION" // 先を越された
  | "CONSECUTIVE" // 同じ人が連続で繋げようとした
  | "BAD_START" // 最初のかなが違う
  | "END_N" // 「ん」で終わる
  | "ALREADY_USED" // 使用済み
  | "NG_WORD" // モデレーションNG
  | "NOT_IN_DICT"; // 辞書にない

export interface SubmitSuccess {
  ok: true;
  word: WordRecord;
  version: number;
}

export interface SubmitFailure {
  ok: false;
  code: SubmitErrorCode;
  message: string;
  // STALE_VERSION のときのみ
  winner?: { reading: string; displayName: string };
  stillUsable?: boolean;
  newHead?: string;
  newNextKana?: string;
}

export type SubmitResult = SubmitSuccess | SubmitFailure;
