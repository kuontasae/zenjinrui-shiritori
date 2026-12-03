import { renderOgImage, OG_SIZE } from "@/lib/og-image";

// Xカード用も同じ動的画像を使う
export const alt = "全人類しりとり - 人類全員で繋ぐ1本のしりとり";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return renderOgImage();
}
