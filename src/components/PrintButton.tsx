"use client";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="btn-ghost py-1.5">
      Print
    </button>
  );
}
