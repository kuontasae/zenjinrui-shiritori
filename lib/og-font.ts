// OG画像用に日本語フォント (Noto Sans JP) のサブセットを Google Fonts から取得する。
// next/og (Satori) のデフォルトフォントには日本語グリフがないため、そのままでは
// 日本語が豆腐（□）になる。画像に出る文字は「かな全種＋数字＋固定文の漢字」に
// 限られるので、Google Fonts の text= サブセット化で必要なグリフだけを取得し、
// プロセス内にキャッシュする（取得は初回のみ）。

const STATIC_KANJI = "全人類回続今次言葉誰繋始記録挑戦的";
const SYMBOLS = "0123456789,#『』・、。！？%／";

function subsetChars(): string {
  let s = STATIC_KANJI + SYMBOLS;
  // ひらがな ぁ(0x3041)〜ゖ(0x3096)、カタカナ ァ(0x30A1)〜ヶ(0x30F6)、長音 ー
  for (let c = 0x3041; c <= 0x3096; c++) s += String.fromCodePoint(c);
  for (let c = 0x30a1; c <= 0x30f6; c++) s += String.fromCodePoint(c);
  s += "ー";
  return s;
}

export interface OgFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700 | 900;
  style: "normal";
}

type FontCache = { promise: Promise<OgFont[]> };
const g = globalThis as unknown as { __ogFontCache?: FontCache };

async function fetchFonts(): Promise<OgFont[]> {
  const text = encodeURIComponent(subsetChars());
  const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700;900&text=${text}&display=swap`;
  // 古めのUAを名乗ると woff2 ではなく ttf のURLが返る（Satoriはwoff2非対応）
  const css = await (
    await fetch(cssUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/534.36 (KHTML, like Gecko) Chrome/30.0.1599.101 Safari/534.36",
      },
    })
  ).text();

  const fonts: OgFont[] = [];
  const blockRe = /@font-face\s*{([^}]*)}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(css)) !== null) {
    const block = m[1];
    const weight = Number(block.match(/font-weight:\s*(\d+)/)?.[1] ?? 400);
    const url = block.match(/url\((https:[^)]+)\)/)?.[1];
    if (!url || ![400, 700, 900].includes(weight)) continue;
    const data = await (await fetch(url)).arrayBuffer();
    fonts.push({
      name: "Noto Sans JP",
      data,
      weight: weight as OgFont["weight"],
      style: "normal",
    });
  }
  return fonts;
}

/** 取得済みフォントを返す。失敗したら空配列（画像生成自体は続行する）。 */
export async function loadOgFonts(): Promise<OgFont[]> {
  if (!g.__ogFontCache) {
    g.__ogFontCache = {
      promise: fetchFonts().catch((e) => {
        console.error("OG用フォントの取得に失敗:", e);
        return [];
      }),
    };
  }
  return g.__ogFontCache.promise;
}
