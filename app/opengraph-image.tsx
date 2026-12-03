import { renderOgImage, OG_SIZE } from "@/lib/og-image";

// 現在のチェーン状態を反映する動的OG画像。
// ※このプロジェクトは cacheComponents 有効のため runtime/dynamic 指定は不可。
// リクエスト時生成は lib/og-image.tsx 内の connection() で担保する。
export const alt = "全人類しりとり - 人類全員で繋ぐ1本のしりとり";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return renderOgImage();
}
