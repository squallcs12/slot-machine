"use client";

import { useEffect, useState } from "react";

import { fetchHistory, formatAmount, type HistoryItem, type SpinOutcome } from "@/lib/api";

export default function SpinHistory({
  refreshKey,
  selectedId,
  onSelect,
}: {
  /** Changes after every spin, which reloads the first page. */
  refreshKey: number;
  selectedId: number | null;
  onSelect: (id: number, outcome: SpinOutcome) => void;
}) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchHistory(1)
      .then((first) => {
        setItems(first.results);
        setPage(1);
        setHasMore(first.next !== null);
        setError(null);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoaded(true));
  }, [refreshKey]);

  async function loadMore() {
    try {
      const more = await fetchHistory(page + 1);
      setItems((current) => [...current, ...more.results]);
      setPage(page + 1);
      setHasMore(more.next !== null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="history" aria-label="Spin history">
      <h2>Your past spins</h2>
      {!loaded && <p>Loading history…</p>}
      {error && <p role="alert">{error}</p>}
      {loaded && !error && items.length === 0 && <p>No spins yet.</p>}
      {items.length > 0 && (
        <ol>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === selectedId}
                onClick={() => onSelect(item.id, item.result)}
              >
                #{item.id} · {new Date(item.created_at).toLocaleTimeString()} · Bet{" "}
                {formatAmount(item.result.bet)} ·{" "}
                {item.result.total_win > 0
                  ? `Win ${formatAmount(item.result.total_win)}`
                  : "No win"}
              </button>
            </li>
          ))}
        </ol>
      )}
      {hasMore && (
        <button type="button" onClick={loadMore}>
          Load more
        </button>
      )}
    </section>
  );
}
