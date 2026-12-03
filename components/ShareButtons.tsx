"use client";

import { useEffect, useState } from "react";
import { getSiteUrl } from "@/lib/site";

interface Props {
  /** 共有する文章（OGPのタイトルではなく、投稿本文として使う） */
  text: string;
  /** 目立つ配置（繋いだ直後）かどうか */
  prominent?: boolean;
}

/**
 * 共有ボタン一式: X / LINE / リンクコピー / 端末の共有シート (Web Share API)。
 * 「自分が繋いだ」実績共有と「現在の状態」共有の両方で使う共通コンポーネント。
 */
export default function ShareButtons({ text, prominent = false }: Props) {
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const url = getSiteUrl();

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && !!navigator.share);
  }, []);

  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    text
  )}&url=${encodeURIComponent(url)}&hashtags=${encodeURIComponent(
    "全人類しりとり"
  )}`;
  const lineUrl = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(
    url
  )}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // クリップボードが使えない環境では何もしない
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: "全人類しりとり", text, url });
    } catch {
      // ユーザーがキャンセルした場合は何もしない
    }
  }

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        padding: prominent ? "10px 16px 0" : undefined,
      }}
    >
      <a
        href={xUrl}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          flex: "1 1 40%",
          textAlign: "center",
          padding: "10px",
          borderRadius: 10,
          background: "#000",
          color: "#fff",
          fontWeight: 700,
          fontSize: 13,
          textDecoration: "none",
        }}
      >
        Xでシェア
      </a>
      <a
        href={lineUrl}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          flex: "1 1 40%",
          textAlign: "center",
          padding: "10px",
          borderRadius: 10,
          background: "#06c755",
          color: "#fff",
          fontWeight: 700,
          fontSize: 13,
          textDecoration: "none",
        }}
      >
        LINEで送る
      </a>
      <button
        className="ghost"
        style={{ flex: "1 1 40%" }}
        onClick={copyLink}
        type="button"
      >
        {copied ? "コピーしました！" : "リンクをコピー"}
      </button>
      {canNativeShare && (
        <button
          className="ghost"
          style={{ flex: "1 1 40%" }}
          onClick={nativeShare}
          type="button"
        >
          その他の共有…
        </button>
      )}
    </div>
  );
}
