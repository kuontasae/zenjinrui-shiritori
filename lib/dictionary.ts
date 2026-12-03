import fs from "node:fs";
import path from "node:path";
import { normalizeReading } from "./kana";

// 辞書は「読み（ひらがな）」をキーにした集合。
// デモモードでは、scripts/build-dictionary.mjs が生成した本番辞書
// data/dictionary.csv（約331万語）があればそれを、なければ
// data/starter-dictionary.txt（スターター約360語）を読み込む。
// 本番では同じ生成辞書を Supabase の dictionary_words テーブルに投入し、
// 判定は RPC 内で行う（このファイルは使わない）。

let dictCache: Set<string> | null = null;
let ngCache: Set<string> | null = null;

function loadWordList(file: string): Set<string> {
  const p = path.join(process.cwd(), "data", file);
  const text = fs.readFileSync(p, "utf-8");
  const set = new Set<string>();
  for (const line of text.split("\n")) {
    const w = line.trim();
    if (!w || w.startsWith("#")) continue;
    set.add(normalizeReading(w));
  }
  return set;
}

function loadGeneratedDictionary(): Set<string> | null {
  const p = path.join(process.cwd(), "data", "dictionary.csv");
  if (!fs.existsSync(p)) return null;
  const text = fs.readFileSync(p, "utf-8");
  const set = new Set<string>();
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("reading,")) continue;
    const reading = line.slice(0, line.lastIndexOf(","));
    if (reading) set.add(reading); // 生成時点で正規化済み
  }
  return set;
}

export function getDictionary(): Set<string> {
  if (!dictCache) {
    dictCache = loadGeneratedDictionary() ?? loadWordList("starter-dictionary.txt");
  }
  return dictCache;
}

export function getNgWords(): Set<string> {
  if (!ngCache) ngCache = loadWordList("ng-words.txt");
  return ngCache;
}

export function isInDictionary(reading: string): boolean {
  return getDictionary().has(reading);
}

export function isNgWord(reading: string): boolean {
  return getNgWords().has(reading);
}
