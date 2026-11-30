"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Asks the worker for a new brief. `pending` (a request the worker has not answered yet) comes from the server;
 * `clicked` only covers the moment before the server knows. The parent keys this on the brief's time, so a new
 * brief brings the button back: holding the first `pending` in state left "Requested…" up until a full reload.
 */
export function BriefRefresh({ label, requestedLabel, pending }: { label: string; requestedLabel: string; pending: boolean }) {
  const router = useRouter();
  const [clicked, setClicked] = useState(false);
  if (pending || clicked) return <span className="text-[11px] text-muted">{requestedLabel}</span>;
  return (
    <button
      type="button"
      className="rounded-md border border-line px-2 py-0.5 text-[11px] text-ink-2 hover:bg-surface-2"
      onClick={async () => {
        setClicked(true);
        try {
          const res = await fetch("/api/brief", { method: "POST" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          router.refresh();
        } catch {
          // Not stored (offline, refused): offer the button again.
          setClicked(false);
        }
      }}
    >
      {label}
    </button>
  );
}
