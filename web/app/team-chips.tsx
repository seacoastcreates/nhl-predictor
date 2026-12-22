"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TEAMS, blockStyle } from "@/lib/teams";

/**
 * Every team as a coloured chip linking to its prediction history. Once the
 * chips scroll off the top, a one-line copy stays pinned under the header.
 */
export function TeamChips({ playing }: { playing: string[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const check = () => setPinned(el.getBoundingClientRect().bottom < 64);
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => { window.removeEventListener("scroll", check); window.removeEventListener("resize", check); };
  }, []);

  const tonight = new Set(playing);
  const ordered = [...TEAMS.filter((t) => tonight.has(t.abbr)), ...TEAMS.filter((t) => !tonight.has(t.abbr))];

  const chip = (abbr: string, name: string, small: boolean) => (
    <Link key={abbr} href={`/history?team=${abbr}`} style={blockStyle(abbr)} title={`${name}: every prediction`}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full font-semibold transition hover:brightness-110 ${small ? "px-3.5 py-1.5 text-sm" : "px-5 py-3 text-base sm:text-lg"}`}>
      {small ? abbr : name}
      {tonight.has(abbr) && <span className="size-1.5 rounded-full bg-current" aria-label="plays on this slate" />}
    </Link>
  );

  return (
    <>
      <div ref={wrap} className="flex flex-wrap gap-2.5">
        {ordered.map((t) => chip(t.abbr, t.name, false))}
      </div>
      {pinned && (
        <div className="fixed inset-x-0 top-0 z-20 border-b border-line bg-page/95 backdrop-blur sm:top-16">
          <div className="rail mx-auto max-w-6xl gap-2! px-5 py-2.5">
            {ordered.map((t) => chip(t.abbr, t.name, true))}
          </div>
        </div>
      )}
    </>
  );
}
