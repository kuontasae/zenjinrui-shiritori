import type { Metadata } from "next";
import "./globals.css";
import { getSiteUrl } from "@/lib/site";

const title = "全人類しりとり";
const description =
  "人類全員で1本のしりとりを繋ぐサイトゲーム。使われた言葉は二度と使えません。";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title,
  description,
  openGraph: {
    title,
    description,
    url: "/",
    siteName: title,
    type: "website",
    locale: "ja_JP",
    // 画像は app/opengraph-image.tsx の動的生成（現在のチェーン状態を反映）
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    // 画像は app/twitter-image.tsx の動的生成
  },
};

// 静的アセットとして配信されるとHTMLがエッジに長期キャッシュされ、
// デプロイしても古いページが配信され続けるため、常に動的レンダリングにする
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
