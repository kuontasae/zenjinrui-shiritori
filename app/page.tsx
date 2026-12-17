"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ChainState, SubmitResult, WordRecord } from "@/lib/types";
import { getSupabase } from "@/lib/supabase";
import { normalizeReading } from "@/lib/kana";
import { formatDateTime } from "@/lib/format";
import ShareButtons from "@/components/ShareButtons";

interface StateResponse extends ChainState {
  mode: string;
}


/** 先頭の言葉が長いほど文字を小さくして、はみ出しを防ぐ */
function headFontSize(reading?: string): number {
  const len = reading ? [...reading].length : 0;
  if (len <= 6) return 46;
  if (len <= 10) return 38;
  if (len <= 15) return 30;
  if (len <= 20) return 24;
  return 20;
}

export default function Home() {
  const [state, setState] = useState<StateResponse | null>(null);
  const [mine, setMine] = useState<WordRecord[]>([]);
  const [anonId, setAnonId] = useState("");
  const [name, setName] = useState("");
  const [word, setWord] = useState("");
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgKind, setMsgKind] = useState<"ok" | "err" | "">("");
  const [lastConnected, setLastConnected] = useState<WordRecord | null>(null);
  const [loadError, setLoadError] = useState(false);
  const stateRef = useRef<StateResponse | null>(null);
  stateRef.current = state;

  // 匿名ID（アカウントなし。localStorageに保存）
  useEffect(() => {
    let id = localStorage.getItem("zs_anon_id");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("zs_anon_id", id);
    }
    setAnonId(id);
    setName(localStorage.getItem("zs_name") ?? "");
  }, []);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/state");
      if (!r.ok) throw new Error("state fetch failed");
      const s = await r.json();
      setState(s);
      setLoadError(false);
    } catch {
      // DB障害時は「0回」の空チェーンに見せず、接続エラーとして表示する
      setLoadError(true);
    }
  }, []);

  // 接続エラー中は5秒ごとに再試行する（復旧したら自動で表示に戻る）
  useEffect(() => {
    if (!loadError) return;
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [loadError, refresh]);

  const refreshMine = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const m = await fetch(`/api/mine?anonId=${encodeURIComponent(id)}`).then(
        (r) => r.json()
      );
      setMine(m.items ?? []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (anonId) refreshMine(anonId);
  }, [anonId, refreshMine]);

  // リアルタイム更新: Supabaseモードでは Realtime 購読、デモモードではポーリング
  useEffect(() => {
    const sb = getSupabase();
    if (sb) {
      const channel = sb
        .channel("words-changes")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "words" },
          () => {
            refresh();
            if (anonId) refreshMine(anonId);
          }
        )
        .subscribe();
      return () => {
        sb.removeChannel(channel);
      };
    }
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh, refreshMine, anonId]);

  async function handleSubmit() {
    const current = stateRef.current;
    if (!current || sending) return;
    setSending(true);
    setMsg("");
    setMsgKind("");
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word,
          displayName: name,
          anonId,
          baseVersion: current.version,
        }),
      });
      const result: SubmitResult = await res.json();
      if (result.ok) {
        setMsg(
          `繋げた！ #${result.word.position} に『${result.word.reading}』が記録されました`
        );
        setMsgKind("ok");
        setLastConnected(result.word);
        setWord("");
        localStorage.setItem("zs_name", name);
        await refresh();
        await refreshMine(anonId);
      } else {
        let text = result.message;
        if (result.code === "STALE_VERSION") {
          text += result.stillUsable
            ? `。あなたの『${normalizeReading(word)}』は新しい言葉にも繋げられます。そのままもう一度どうぞ`
            : `。あなたの言葉は新しい言葉には繋げられません`;
        }
        setMsg(text);
        setMsgKind("err");
        await refresh();
      }
    } catch {
      setMsg("通信エラーが発生しました。もう一度試してね");
      setMsgKind("err");
    } finally {
      setSending(false);
    }
  }

  // 繋いだ直後の実績シェア文
  const achievementText = lastConnected
    ? `全人類しりとり #${lastConnected.position}『${lastConnected.reading}』を繋ぎました！`
    : null;
  // 現在の状態のシェア文（いつでも使える一般シェア用）
  const generalShareText = state?.head
    ? `全人類しりとりは今 #${state.version}『${state.head.reading}』まで続いてる。次は『${state.nextKana}』から、誰か繋いで`
    : "全人類しりとり - 人類全員で1本のしりとりを繋ぐゲーム";

  return (
    <div className="wrap">
      <div className="card">
        <div className="header">
          <div className="logo">全人類しりとり</div>
        </div>

        {loadError && !state ? (
          <div className="count-block">
            <div style={{ fontSize: 15, fontWeight: 700 }}>
              チェーンに接続できませんでした
            </div>
            <div className="small" style={{ marginTop: 6 }}>
              チェーン自体は消えていません。少し待つと自動で再接続します
            </div>
          </div>
        ) : (
          <>
        <div className="count-block">
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            人類全員でつないで
          </div>
          <div>
            <span className="count-num">
              {state ? state.version.toLocaleString() : "…"}
            </span>{" "}
            <span className="count-unit">回続いています</span>
          </div>
          {state?.mode === "demo" && (
            <div className="small">ローカルデモモードで動作中</div>
          )}
        </div>

        <div className="head-card">
          <div className="small">
            いまの言葉 #{state?.head?.position ?? "—"}
            {state?.head
              ? ` ・ ${state.head.displayName} さんが ${formatDateTime(
                  state.head.createdAt
                )} に繋ぎました`
              : ""}
          </div>
          <div
            className="head-word"
            style={{ fontSize: headFontSize(state?.head?.reading) }}
          >
            {state?.head?.reading ?? "…"}
          </div>
          <div className="next-badge">次は「{state?.nextKana ?? "…"}」から</div>
        </div>
          </>
        )}

        <div className="form-block">
          <label className="field-label" htmlFor="name-input">
            名前（任意）
          </label>
          <input
            id="name-input"
            className="name-input"
            type="text"
            placeholder="空欄なら「名無しの人類」"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
          />
          <label
            className="field-label"
            htmlFor="word-input"
            style={{ marginTop: 8 }}
          >
            つなぐ言葉
          </label>
          <div className="input-row">
            <input
              id="word-input"
              className="word-input"
              type="text"
              placeholder={
                state
                  ? `${state.nextKana} から始まる言葉`
                  : "言葉をかなで入力"
              }
              value={word}
              onChange={(e) => setWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSubmit();
              }}
            />
            <button
              className="primary big"
              onClick={handleSubmit}
              disabled={sending || !state}
            >
              つなぐ
            </button>
          </div>
        </div>
        <div className={`msg ${msgKind}`}>{msg || "　"}</div>
        <div className="small">
          入力は「かな」だけ。カタカナは自動でひらがなになります。漢字は使えません
        </div>

        {achievementText && (
          <div style={{ paddingTop: 4 }}>
            <ShareButtons
              text={achievementText}
              label="繋いだことをシェア"
              variant="primary"
            />
          </div>
        )}

        <div className="section">
          <div className="section-title">
            <span>あなたの記録</span>
          </div>
          {mine.length === 0 ? (
            <div className="small" style={{ marginTop: 8, fontSize: 13 }}>
              まだありません。最初の1語をつないでみて
            </div>
          ) : (
            <div className="history-list">
              {mine.slice(0, 5).map((w) => (
                <div className="history-row" key={w.id}>
                  <span className="no">#{w.position}</span>
                  <span className="w">{w.reading}</span>
                  <span className="by">
                    {w.displayName} ・ {formatDateTime(w.createdAt)}
                  </span>
                  <ShareButtons
                    text={`全人類しりとり #${w.position}『${w.reading}』を繋ぎました！`}
                    label="共有"
                    variant="mini"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 広告枠はゲーム画面の外（履歴の下）にのみ置く */}
        <div className="ad-slot">広告枠（準備中）</div>

        <div className="footer-links">
          <div style={{ flex: 1 }}>
            <ShareButtons text={generalShareText} label="共有する" />
          </div>
          <Link href="/history">履歴を見る</Link>
        </div>
        <Link href="/about" className="text-link">
          遊び方・ルール
        </Link>
      </div>
    </div>
  );
}
