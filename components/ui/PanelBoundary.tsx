"use client";

import { catchError, type ErrorInfo } from "next/error";

// Keeps a failure inside its panel. The app had no error boundary at all: one panel reading a stored JSON blob of
// an unexpected shape (an older worker, a hand-edited row) replaced the whole page with Next's error screen.

function PanelFallback({ message, retryLabel }: { message: string; retryLabel: string }, { retry }: ErrorInfo) {
  return (
    <div role="alert" className="flex flex-1 flex-col items-start gap-2 py-4 text-sm text-ink-2">
      <p>{message}</p>
      <button type="button" className="rounded-md border border-line px-2 py-0.5 text-[11px] text-ink-2 hover:bg-surface-2" onClick={() => retry()}>
        {retryLabel}
      </button>
    </div>
  );
}

export const PanelBoundary = catchError(PanelFallback);
