"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ChainState, SubmitResult, WordRecord } from "@/lib/types";
import { getSupabase } from "@/lib/supabase";
import { normalizeReading } from "@/lib/kana";
import ShareButtons from "@/components/ShareButtons";

interface StateResponse extends ChainState {
  mode: string;
}

export default function Home() {
  const [state, setState] = useState<StateResponse | null>(null);
  const [recent, setRecent] = useState<WordRecord[]>([]);
  const [mine, setMine] = useState<WordRecord[]>([]);
  const [anonId, setAnonId] = useState("");
  const [name, setName] = useState("");
  const [word, setWord] = useState("");
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgKind, setMsgKind] = useState<"ok" | "err" | "">("");
  const [lastConnected, setLastConnected] = useState<WordRecord | null>(null);
  const [showEveryone, setShowEveryone] = useState(false);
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
      const [s, h] = await Promise.all([
        fetch("/api/state").then((r) => r.json()),
        fetch("/api/history?page=1&perPage=5").then((r) => r.json()),
      ]);
      setState(s);
      setRecent(h.items ?? []);
    } catch {
      /* ネットワークエラー時は次回ポーリングで回復 */
    }
  }, []);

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
          `繋げた！ #${result.word.id} に『${result.word.reading}』が記録されました`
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
    ? `全人類しりとり #${lastConnected.id}『${lastConnected.reading}』を繋ぎました！`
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
            いまの言葉 #{state?.head?.id ?? "—"}
            {state?.head ? ` ・ ${state.head.displayName} さんが繋ぎました` : ""}
          </div>
          <div className="head-word">{state?.head?.reading ?? "…"}</div>
          <div className="next-badge">次は「{state?.nextKana ?? "…"}」から</div>
        </div>

        <div className="form-block">
          <input
            type="text"
            placeholder="名前（任意）空欄なら「名無しの人類」"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
          />
          <div className="input-row">
            <input
              type="text"
              placeholder={
                state
                  ? `${state.nextKana} から始まる言葉をかなで入力`
                  : "言葉をかなで入力"
              }
              value={word}
              onChange={(e) => setWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSubmit();
              }}
            />
            <button
              className="primary"
              onClick={handleSubmit}
              disabled={sending || !state}
            >
              つなぐ
            </button>
          </div>
        </div>
        <div className={`msg ${msgKind}`}>{msg || "　"}</div>
        <div style={{ padding: "0 16px" }} className="small">
          入力は「かな」だけ。カタカナは自動でひらがなになります。漢字は使えません
        </div>

        {achievementText && (
          <div>
            <div
              className="small"
              style={{ padding: "8px 16px 0", fontWeight: 700 }}
            >
              繋いだことをシェアしよう
            </div>
            <ShareButtons text={achievementText} prominent />
          </div>
        )}

        <div className="section">
          <div className="section-title">
            <span>あなたの記録</span>
            <span className="small">アカウント不要・この端末に残ります</span>
          </div>
          {mine.length === 0 ? (
            <div className="small" style={{ marginTop: 8, fontSize: 13 }}>
              まだありません。最初の1語をつないでみて
            </div>
          ) : (
            <div className="history-list">
              {mine.slice(0, 5).map((w) => (
                <div className="history-row" key={w.id}>
                  <span className="no">#{w.id}</span>
                  <span className="w">{w.reading}</span>
                  <span className="by">{w.displayName}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="section">
          <button
            className="ghost"
            style={{ width: "100%" }}
            onClick={() => setShowEveryone((v) => !v)}
            aria-expanded={showEveryone}
          >
            {showEveryone ? "みんなの履歴を閉じる" : "みんなの履歴を見る"}
          </button>
          {showEveryone && (
            <>
              <div className="section-title" style={{ marginTop: 10 }}>
                <span>みんなの履歴</span>
                <span className="small">最近のつながり</span>
              </div>
              <div className="history-list">
                {recent.map((w) => (
                  <div className="history-row" key={w.id}>
                    <span className="no">#{w.id}</span>
                    <span className="w">{w.reading}</span>
                    <span className="by">{w.displayName}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="section">
          <div className="section-title">
            <span>このしりとりをシェア</span>
          </div>
          <div style={{ marginTop: 8 }}>
            <ShareButtons text={generalShareText} />
          </div>
        </div>

        {/* 広告枠はゲーム画面の外（履歴の下）にのみ置く */}
        <div className="ad-slot">広告枠（準備中）</div>

        <div className="footer-links">
          <Link href="/history">全履歴を見る</Link>
          <Link href="/about">遊び方・ルール</Link>
        </div>
      </div>
    </div>
  );
}
