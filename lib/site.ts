// サイトの公開URL。共有リンクやOGPの基準URLに使う。
// 本番では NEXT_PUBLIC_SITE_URL（例: https://shiritori.example.com）を設定する。
// 未設定時はブラウザの現在のオリジン→ localhost の順にフォールバックする。
export function getSiteUrl(): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "http://localhost:3000";
}
