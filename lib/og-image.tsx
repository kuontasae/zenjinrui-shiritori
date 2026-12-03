import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { fetchState } from "./server";
import { loadOgFonts } from "./og-font";

export const OG_SIZE = { width: 1200, height: 630 };

/**
 * 現在のチェーン状態を描いた動的OG画像を生成する。
 * app/opengraph-image.tsx と app/twitter-image.tsx の共通実装。
 * データ取得はアプリ本体と同じ fetchState()（Supabase／デモ両対応）。
 */
export async function renderOgImage(): Promise<ImageResponse> {
  // cacheComponents 下でリクエスト時に最新状態を読むための指定
  await connection();
  let version = 0;
  let headReading = "しりとり";
  let nextKana = "り";
  try {
    const state = await fetchState();
    version = state.version;
    if (state.head) headReading = state.head.reading;
    nextKana = state.nextKana;
  } catch {
    // 状態が取れないときは初期値で画像だけは返す
  }
  const fonts = await loadOgFonts();
  const fontFamily = fonts.length ? "Noto Sans JP" : "sans-serif";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#ffffff",
          fontFamily,
          padding: "48px",
        }}
      >
        <div
          style={{
            fontSize: 44,
            fontWeight: 900,
            color: "#111111",
            letterSpacing: "0.05em",
          }}
        >
          全人類しりとり
        </div>
        <div
          style={{
            marginTop: 18,
            fontSize: 34,
            fontWeight: 700,
            color: "#8a8a8a",
            display: "flex",
          }}
        >
          人類全員でつないで
          <span style={{ color: "#111111", fontWeight: 900 }}>
            {version.toLocaleString()}回
          </span>
          続いています
        </div>
        <div
          style={{
            marginTop: 30,
            backgroundColor: "#ffffff",
            border: "2px solid #e6e6e6",
            borderRadius: 24,
            padding: "26px 56px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <div style={{ fontSize: 24, color: "#8a8a8a", display: "flex" }}>
            いまの言葉 #{version}
          </div>
          <div
            style={{
              fontSize: 110,
              fontWeight: 900,
              color: "#111111",
              letterSpacing: "0.08em",
              lineHeight: 1.2,
            }}
          >
            {headReading}
          </div>
        </div>
        <div
          style={{
            marginTop: 28,
            backgroundColor: "#111111",
            color: "#ffffff",
            fontSize: 34,
            fontWeight: 900,
            borderRadius: 999,
            padding: "10px 34px",
            display: "flex",
          }}
        >
          次は「{nextKana}」から、誰か繋いで
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: fonts.length ? fonts : undefined,
      headers: {
        // 状態が動く画像なので短めにキャッシュする
        "Cache-Control":
          "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
