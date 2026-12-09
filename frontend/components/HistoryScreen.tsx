"use client";

import Link from "next/link";
import { useState } from "react";

import ReelWindow from "@/components/ReelWindow";
import ResultSummary from "@/components/ResultSummary";
import SpinHistory from "@/components/SpinHistory";
import type { SpinOutcome } from "@/lib/api";

export default function HistoryScreen() {
  const [selected, setSelected] = useState<{ id: number; outcome: SpinOutcome } | null>(null);

  return (
    <section className="machine" aria-label="Spin history page">
      <header className="topbar">
        <Link href="/">← Back to the game</Link>
      </header>

      <h1>Spin history</h1>

      {selected && <p className="viewing">Viewing spin #{selected.id}</p>}
      <ReelWindow outcome={selected ? selected.outcome : null} />
      {selected && <ResultSummary outcome={selected.outcome} />}

      <SpinHistory
        selectedId={selected ? selected.id : null}
        onSelect={(id, outcome) => setSelected({ id, outcome })}
      />
    </section>
  );
}
