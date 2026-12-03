"use client";

import { useEffect, useState } from "react";
import { getSiteUrl } from "@/lib/site";

interface Props {
  /** 共有する文章（投稿本文として使う） */
  text: string;
  /** トリガーボタンのラベル */
  label?: string;
  /** トリガーボタンの見た目: primary（黒）か ghost（枠線） */
  variant?: "primary" | "ghost" | "mini";
}

/**
 * 共有コンポーネント。
 * ボタン1つだけを表示し、押すと下からシートが出て
 * X / LINE / リンクコピー / 端末の共有シート を選べる。
 */
export default function ShareButtons({
  text,
  label = "共有する",
  variant = "ghost",
}: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const url = getSiteUrl();

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && !!navigator.share);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open ]);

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
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 900);
    } catch {
      // クリップボードが使えない環境では何もしない
    }
  }

  async function nativeShare() {
    setOpen(false);
    try {
      await navigator.share({ title: "全人類しりとり", text, url });
    } catch {
      // ユーザーがキャンセルした場合は何もしない
    }
  }

  return (
    <>
      <button
        type="button"
        className={
          variant === "primary"
            ? "primary"
            : variant === "mini"
              ? "mini-share"
              : "ghost"
        }
        style={variant === "mini" ? undefined : { width: "100%" }}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <div className="sheet-overlay" onClick={() => setOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <a
              className="sheet-row"
              href={xUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Xでポスト
            </a>
            <a
              className="sheet-row"
              href={lineUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              LINEで送る
            </a>
            <button type="button" className="sheet-row" onClick={copyLink}>
              {copied ? "コピーしました" : "リンクをコピー"}
            </button>
            {canNativeShare && (
              <button type="button" className="sheet-row" onClick={nativeShare}>
                その他の共有…
              </button>
            )}
            <button
              type="button"
              className="sheet-cancel"
              onClick={() => setOpen(false)}
            >
              キャンセル
            </button>
          </div>
        </div>
      )}
    </>
  );
}
