#!/usr/bin/env node
/**
 * 辞書ビルドパイプライン: 全人類しりとり用「読み（ひらがな）辞書」の生成
 *
 * 方針（確定仕様）: 辞書は「できるだけ緩く」。
 *   どこかの辞書ソースに載っている言葉は原則すべて有効。
 *   タグ（俗語・方言・古語・廃語・外来語など）による除外はしない。
 *   品詞も問わない（見出し語＝辞書形のみを収録するので、活用形は自然に含まれない）。
 *   弾かれるのは「どのソースにも載っていない＝個人の造語」だけ。
 *   モデレーションNGは辞書とは別 (data/ng-words.txt) で判定時に適用する。
 *
 * ソース（すべて合体＝union）:
 *   1. SudachiDict Full ... Apache License 2.0 (Works Applications)
 *      - lex.csv 群 (small_lex.csv / core_lex.csv / notcore_lex.csv)
 *      - 入手: https://github.com/WorksApplications/SudachiDict の配布S3からCSVを取得し展開
 *   2. NEologd (mecab-unidic-neologd / mecab-ipadic-neologd) ... Apache License 2.0
 *      - seed CSV 群。新語・俗語・Wikipedia/はてな由来の固有名詞が厚い
 *      - 入手: https://github.com/neologd/mecab-unidic-neologd
 *   3. JMdict ... CC BY-SA 4.0 (EDRDG)
 *      - JMdict XML (JMdict.gz)。見出しの読み (reb) を収録
 *      - 入手: https://www.edrdg.org/jmdict/j_jmdict.html
 *   4. JMnedict ... CC BY-SA 4.0 (EDRDG)
 *      - JMnedict XML。固有名詞（人名・地名・組織・作品名）の読みを収録
 *
 * 使い方:
 *   mkdir -p data/sources
 *   # 各ソースを data/sources/ 以下に置く:
 *   #   data/sources/sudachidict/*.csv
 *   #   data/sources/neologd/*.csv
 *   #   data/sources/JMdict.xml  (解凍済み)
 *   #   data/sources/JMnedict.xml (解凍済み)
 *   node scripts/build-dictionary.mjs [--limit N]
 *
 * 出力:
 *   data/dictionary.csv          (reading,source のCSV)
 *   supabase/dictionary-import.sql (dictionary_words への投入用SQL)
 *
 * 注意: ソースCSVの列位置は辞書の版で変わりうるため、下の COLUMN 設定で調整できるようにしてある。
 *       SudachiDict / NEologd の MeCab系CSV は「読み」が後方列にあるため、版を変えたら
 *       サンプル行で必ず目視確認すること。
 *
 * 本番生成で使った版 (2026-12-03):
 *   SudachiDict v20261015 (sudachidict-raw v1 の small/core/notcore_lex.zip)
 *   NEologd seed 20200910 (mecab-unidic / mecab-ipadic の user-dict-seed)
 *   JMdict / JMnedict は 2026-12-03 時点の最新版 (edrdg.org)
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT, "data", "sources");
const args = process.argv.slice(2);
const limitIdx = args.indexOf("--limit");
const LIMIT = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;

// MeCab系CSVの「読み」列インデックス（0始まり）。配列の場合は全列を採用する。
// 【2026-12-03 実ファイル (SudachiDict v20261015 / NEologd seed 20200910) で目視確認済み】
// SudachiDict V1 lex.csv: 先頭にヘッダー行があり、列は
//   表層,左ID,右ID,コスト,見出し形,品詞(6列),読み形(11),正規化形,辞書形,...
//   → 読みは 11（旧V0形式の 13 ではない。版で変わるので必ずサンプル行を確認すること）
// NEologd unidic seed: 品詞6列の後に [10]読み と [13]語彙素読み があり、
//   長音の表記が異なる場合がある（コウギョウ / コウギョー）ため両方を採用する（緩い方針）
// NEologd ipadic seed: 表層,左ID,右ID,コスト,品詞(4列),活用型,活用形,原形,読み(11),発音 → 11
const COLUMN = {
  sudachidict: { reading: [11] },
  neologdUnidic: { reading: [10, 13] },
  neologdIpadic: { reading: [11] },
};

/** カタカナ→ひらがな正規化（lib/kana.ts と同一ルール） */
function normalize(input) {
  let out = "";
  for (const ch of String(input).trim().replace(/\s+/g, "")) {
    const code = ch.codePointAt(0);
    if (code >= 0x30a1 && code <= 0x30f6) out += String.fromCodePoint(code - 0x60);
    else out += ch;
  }
  return out;
}

const KANA_ONLY = /^[ぁ-ゖー]+$/;

function accept(map, reading, source) {
  const r = normalize(reading ?? "");
  if (!r || !KANA_ONLY.test(r)) return; // かな読みでないものはキーにできない
  if (r.length > 30) return; // 異常に長い読み（住所連結など）は除外
  if (!map.has(r)) map.set(r, source);
}

/** 簡易CSVパーサ（引用符対応・1行1レコード前提） */
function parseCsvLine(line) {
  const fields = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") {
      fields.push(cur);
      cur = "";
    } else cur += c;
  }
  fields.push(cur);
  return fields;
}

async function loadCsvDir(map, dir, readingIdxs, source) {
  if (!fs.existsSync(dir)) {
    console.log(`skip ${source}: ${dir} がありません`);
    return 0;
  }
  let n = 0;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".csv"))) {
    const rl = readline.createInterface({
      input: fs.createReadStream(path.join(dir, file), "utf-8"),
      crlfDelay: Infinity,
    });
    for await (const line of rl) {
      if (!line.trim()) continue;
      const fields = parseCsvLine(line);
      for (const idx of readingIdxs) {
        const before = map.size;
        accept(map, fields[idx], source);
        if (map.size > before) n++;
      }
      if (map.size >= LIMIT) return n;
    }
  }
  console.log(`${source}: +${n} 件`);
  return n;
}

/** JMdict / JMnedict XML から <reb>（読み）を抽出する（ストリーミング簡易パース） */
async function loadJmdictXml(map, file, source) {
  if (!fs.existsSync(file)) {
    console.log(`skip ${source}: ${file} がありません`);
    return 0;
  }
  let n = 0;
  const rl = readline.createInterface({
    input: fs.createReadStream(file, "utf-8"),
    crlfDelay: Infinity,
  });
  const re = /<reb>([^<]+)<\/reb>/g;
  for await (const line of rl) {
    let m;
    while ((m = re.exec(line)) !== null) {
      const before = map.size;
      accept(map, m[1], source);
      if (map.size > before) n++;
      if (map.size >= LIMIT) return n;
    }
  }
  console.log(`${source}: +${n} 件`);
  return n;
}

async function main() {
  const map = new Map(); // reading -> source

  await loadCsvDir(map, path.join(SRC_DIR, "sudachidict"), COLUMN.sudachidict.reading, "sudachidict");
  await loadCsvDir(map, path.join(SRC_DIR, "neologd-unidic"), COLUMN.neologdUnidic.reading, "neologd");
  await loadCsvDir(map, path.join(SRC_DIR, "neologd-ipadic"), COLUMN.neologdIpadic.reading, "neologd");
  await loadJmdictXml(map, path.join(SRC_DIR, "JMdict.xml"), "jmdict");
  await loadJmdictXml(map, path.join(SRC_DIR, "JMnedict.xml"), "jmnedict");

  // スターター辞書も常に含める（デモとの一貫性のため）
  const starter = path.join(ROOT, "data", "starter-dictionary.txt");
  if (fs.existsSync(starter)) {
    for (const line of fs.readFileSync(starter, "utf-8").split("\n")) {
      const w = line.trim();
      if (w && !w.startsWith("#")) accept(map, w, "starter");
    }
  }

  const readings = [...map.keys()].sort();
  const csv = ["reading,source", ...readings.map((r) => `${r},${map.get(r)}`)].join("\n") + "\n";
  fs.writeFileSync(path.join(ROOT, "data", "dictionary.csv"), csv);

  const esc = (s) => s.replace(/'/g, "''");
  const BATCH = 1000;
  let sql =
    "-- 生成物: scripts/build-dictionary.mjs\n" +
    "-- 出典: SudachiDict (Apache 2.0) / NEologd (Apache 2.0) / JMdict・JMnedict (CC BY-SA 4.0, EDRDG)\n" +
    "begin;\ndelete from public.dictionary_words;\n";
  for (let i = 0; i < readings.length; i += BATCH) {
    const batch = readings.slice(i, i + BATCH);
    sql +=
      "insert into public.dictionary_words(reading, source) values\n" +
      batch.map((r) => `('${esc(r)}', '${esc(map.get(r))}')`).join(",\n") +
      ";\n";
  }
  sql += "commit;\n";
  fs.writeFileSync(path.join(ROOT, "supabase", "dictionary-import.sql"), sql);

  console.log(`合計 ${readings.length} 件 → data/dictionary.csv, supabase/dictionary-import.sql`);
  const bySource = {};
  for (const s of map.values()) bySource[s] = (bySource[s] ?? 0) + 1;
  console.log("出典別:", bySource);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
