"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  acceptSwapRequest,
  cancelSwapRequest,
  createSwapRequest,
} from "@/lib/actions";
import type { MonthStr } from "@/lib/dates";
import type { SwapRole } from "@/lib/types";

export interface MyShift {
  assignmentId: string;
  role: SwapRole;
  dateLabel: string;
  shiftLabel: string;
  shiftTime: string;
}

export interface OpenSwap {
  swapId: string;
  assignmentId: string;
  dateLabel: string;
  shiftLabel: string;
  shiftTime: string;
  role: SwapRole;
  fromId: string;
  fromName: string;
  note: string;
  /** Set when this person may not take the shift at all; shown instead of the button. */
  blockedReason: string | null;
  /** Overlaps worth confirming before taking it. */
  warnings: string[];
}

export function SwapPanel({
  month,
  sessionId,
  myShifts,
  openSwaps,
}: {
  month: MonthStr;
  sessionId: string | null;
  myShifts: MyShift[];
  openSwaps: OpenSwap[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [offering, setOffering] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState<{ swap: OpenSwap; warnings: string[] } | null>(null);
  const [refused, setRefused] = useState<{ swapId: string; message: string } | null>(null);

  const offeredKeys = new Set(
    openSwaps
      .filter((s) => s.fromId === sessionId)
      .map((s) => `${s.assignmentId}|${s.role}`),
  );

  async function offer(shift: MyShift) {
    setBusy(shift.assignmentId + shift.role);
    try {
      await createSwapRequest({
        month,
        assignmentId: shift.assignmentId,
        role: shift.role,
        toId: null,
        note,
      });
      setOffering(null);
      setNote("");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  // The server re-checks and can still refuse — this reports whatever it says
  // rather than assuming the click succeeded.
  async function take(swap: OpenSwap, acknowledgeWarnings = false) {
    setBusy(swap.swapId);
    setRefused(null);
    try {
      const res = await acceptSwapRequest({ swapId: swap.swapId, acknowledgeWarnings });
      if (res.ok) {
        setConfirming(null);
        router.refresh();
      } else if (res.needsConfirm) {
        setConfirming({ swap, warnings: res.warnings });
      } else {
        setConfirming(null);
        setRefused({ swapId: swap.swapId, message: res.blocks[0] ?? "That didn't work." });
      }
    } finally {
      setBusy(null);
    }
  }

  async function cancel(swap: OpenSwap) {
    setBusy(swap.swapId);
    try {
      await cancelSwapRequest({ swapId: swap.swapId });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  if (!sessionId) {
    return (
      <div className="card p-4 text-sm text-slate-600">
        Sign in with your name to give away or pick up shifts.
      </div>
    );
  }

  return (
    <div className="grid md:grid-cols-2 gap-4">
      {/* My shifts */}
      <div className="card p-4">
        <h3 className="font-semibold text-slate-800 mb-3">My shifts this month</h3>
        {myShifts.length === 0 ? (
          <p className="text-sm text-slate-500">You have no assigned shifts this month.</p>
        ) : (
          <ul className="space-y-2">
            {myShifts.map((s) => {
              const alreadyOffered = offeredKeys.has(`${s.assignmentId}|${s.role}`);
              const id = s.assignmentId + s.role;
              return (
                <li key={id} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm">
                      <span className="font-medium text-slate-800">{s.dateLabel}</span> ·{" "}
                      {s.shiftLabel}
                      <span className="text-slate-500"> ({s.shiftTime})</span>
                      {s.role === "backup" && (
                        <span className="badge bg-slate-100 text-slate-500 ml-1">backup</span>
                      )}
                    </div>
                    {alreadyOffered ? (
                      <span className="badge bg-amber-100 text-amber-700">Offered</span>
                    ) : offering === id ? null : (
                      <button
                        onClick={() => {
                          setOffering(id);
                          setNote("");
                        }}
                        className="btn-ghost py-1 px-2 text-xs"
                      >
                        Offer swap
                      </button>
                    )}
                  </div>
                  {offering === id && (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Optional note (e.g. trade for a weekend)"
                        className="input py-1 text-sm"
                      />
                      <button
                        onClick={() => offer(s)}
                        disabled={busy === id}
                        className="btn-primary py-1 px-3 text-xs"
                      >
                        {busy === id ? "…" : "Post"}
                      </button>
                      <button onClick={() => setOffering(null)} className="text-xs text-slate-500">
                        Cancel
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Open requests */}
      <div className="card p-4">
        <h3 className="font-semibold text-slate-800 mb-3">
          Shifts up for grabs ({openSwaps.length})
        </h3>
        {openSwaps.length === 0 ? (
          <p className="text-sm text-slate-500">No open swap requests right now.</p>
        ) : (
          <ul className="space-y-2">
            {openSwaps.map((s) => {
              const mine = s.fromId === sessionId;
              return (
                <li key={s.swapId} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-sm">
                    <span className="font-medium text-slate-800">{s.dateLabel}</span> ·{" "}
                    {s.shiftLabel} <span className="text-slate-500">({s.shiftTime})</span>
                    {s.role === "backup" && (
                      <span className="badge bg-slate-100 text-slate-500 ml-1">backup</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    from {mine ? "you" : s.fromName}
                    {s.note ? ` — “${s.note}”` : ""}
                  </div>
                  <div className="mt-2">
                    {mine ? (
                      <button
                        onClick={() => cancel(s)}
                        disabled={busy === s.swapId}
                        className="btn-danger py-1 px-3 text-xs"
                      >
                        {busy === s.swapId ? "…" : "Cancel request"}
                      </button>
                    ) : s.blockedReason ? (
                      <p className="rounded-md bg-slate-50 px-2 py-1.5 text-xs text-slate-500">
                        {s.blockedReason}
                      </p>
                    ) : confirming?.swap.swapId === s.swapId ? (
                      <div className="rounded-md border border-amber-200 bg-amber-50 p-2">
                        <p className="text-xs font-medium text-amber-900">
                          This overlaps a shift you already have.
                        </p>
                        <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
                          {confirming.warnings.map((w) => (
                            <li key={w}>{w}</li>
                          ))}
                        </ul>
                        <div className="mt-2 flex gap-2">
                          <button
                            onClick={() => setConfirming(null)}
                            className="btn-ghost py-1 px-3 text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => take(s, true)}
                            disabled={busy === s.swapId}
                            className="btn-primary py-1 px-3 text-xs"
                          >
                            {busy === s.swapId ? "…" : "Take it anyway"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          onClick={() => take(s)}
                          disabled={busy === s.swapId}
                          className="btn-primary py-1 px-3 text-xs"
                        >
                          {busy === s.swapId ? "…" : "Take this shift"}
                        </button>
                        {refused?.swapId === s.swapId && (
                          <p className="mt-1.5 text-xs text-red-600">{refused.message}</p>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
