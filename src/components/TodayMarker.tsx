"use client";

import { useEffect } from "react";

// Marks today's cell in whichever calendar is on screen.
//
// This runs in the browser on purpose. "Today" depends on the viewer's
// timezone, and the pages are server-rendered — a server in UTC would highlight
// the wrong day for anyone working an evening shift in New York. Adding the
// class after hydration sidesteps that, and avoids a hydration mismatch.

export function TodayMarker() {
  useEffect(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    const marked = document.querySelectorAll<HTMLElement>(`[data-day="${today}"]`);
    marked.forEach((el) => {
      el.classList.add("is-today");
      el.setAttribute("aria-current", "date");
    });
    return () => {
      marked.forEach((el) => {
        el.classList.remove("is-today");
        el.removeAttribute("aria-current");
      });
    };
  });

  return null;
}
