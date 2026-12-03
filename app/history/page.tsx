"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { WordRecord } from "@/lib/types";
import { formatDateTime } from "@/lib/format";

const PER_PAGE = 30;

export default function HistoryPage() {
  const [items, setItems] = useState<WordRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (p: number, query: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(p),
        perPage: String(PER_PAGE),
      });
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/history?${params}`).then((r) => r.json());
      setItems(res.items ?? []);
      setTotal(res.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(page, q);
  }, [page, load]); // 検索はボタン/Enterで反映（qは依存に含めない）

  const maxPage = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="wrap">
      <div className="card">
        <div className="header">
          <div className="logo">履歴</div>
          <Link href="/" style={{ fontSize: 13, fontWeight: 700 }}>
            ← トップへ
          </Link>
        </div>
        <div className="form-block" style={{ paddingTop: 14 }}>
          <div className="input-row">
            <input
              type="text"
              placeholder="言葉で検索（使用済みチェックにも使えます）"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setPage(1);
                  load(1, q);
                }
              }}
            />
            <button
              className="primary"
              onClick={() => {
                setPage(1);
                load(1, q);
              }}
            >
              検索
            </button>
          </div>
          <div className="small">
            全 {total.toLocaleString()} 件
            {q.trim() &&
              ` ・「${q.trim()}」の検索結果（ヒットすれば使用済みです）`}
          </div>
        </div>
        <div className="section">
          <div className="history-list">
            {items.map((w) => (
              <div className="history-row" key={w.id}>
                <span className="no">#{w.position}</span>
                <span className="w">{w.reading}</span>
                <span className="by">
                  {w.displayName} ・ {formatDateTime(w.createdAt)}
                </span>
              </div>
            ))}
            {!loading && items.length === 0 && (
              <div className="small" style={{ fontSize: 13 }}>
                見つかりませんでした。その言葉はまだ使われていません
              </div>
            )}
          </div>
        </div>
        <div className="pagination">
          <button
            className="ghost"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            前へ
          </button>
          <span className="small" style={{ fontSize: 13 }}>
            {page} / {maxPage} ページ
          </span>
          <button
            className="ghost"
            disabled={page >= maxPage}
            onClick={() => setPage((p) => p + 1)}
          >
            次へ
          </button>
        </div>
      </div>
    </div>
  );
}
