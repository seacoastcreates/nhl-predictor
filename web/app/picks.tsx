"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { TEAMS, blockStyle } from "@/lib/teams";

// The visitor's own picks, kept in this browser only. Each one stores what the
// model said at the time, so the panel can compare the two once games finish.
export type UserPick = {
  id: string; date: string; away: string; home: string;
  side: string; modelSide: string; modelP: number;
};

const KEY = "open-net-picks";
const EVENT = "open-net-picks-change";
const MAX = 200;

function read(): string {
  try { return window.localStorage.getItem(KEY) ?? "[]"; } catch { return "[]"; }
}
function current(): UserPick[] {
  try { const v = JSON.parse(read()); return Array.isArray(v) ? v : []; } catch { return []; }
}
function write(picks: UserPick[]) {
  try { window.localStorage.setItem(KEY, JSON.stringify(picks.slice(-MAX))); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(fn: () => void) {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => { window.removeEventListener(EVENT, fn); window.removeEventListener("storage", fn); };
}

export function usePicks() {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  const picks = useMemo<UserPick[]>(() => {
    try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
  }, [raw]);
  return {
    picks,
    /** Pick a side; picking the same side again clears it. */
    toggle(p: UserPick) {
      const now = current(); // read fresh, so two quick taps cannot overwrite each other
      const same = now.find((x) => x.id === p.id)?.side === p.side;
      write([...now.filter((x) => x.id !== p.id), ...(same ? [] : [p])]);
    },
    remove(id: string) { write(current().filter((x) => x.id !== id)); },
    clear() { write([]); },
  };
}

type Result = { home_win: boolean | null; started: boolean };

/** Header button that opens the visitor's picks, graded against the model once games finish. */
export function PicksPanel() {
  const { picks, remove, clear } = usePicks();
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<{ [id: string]: Result }>({});
  const box = useRef<HTMLDivElement>(null);
  const ids = picks.map((p) => p.id).join(",");

  useEffect(() => {
    if (!open || !ids) return;
    let live = true;
    fetch(`/api/results?ids=${ids}`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => { if (live) setResults(d); })
      .catch(() => {});
    return () => { live = false; };
  }, [open, ids]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const list = [...picks].reverse();
  const graded = list.filter((p) => results[p.id]?.home_win != null);
  const won = (side: string, p: UserPick) => (side === p.home) === results[p.id].home_win;
  const you = graded.filter((p) => won(p.side, p)).length;
  const model = graded.filter((p) => won(p.modelSide, p)).length;

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="dialog"
        className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-black">
        My picks
        <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-black px-1 text-[11px] text-accent">{picks.length}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Your picks"
          className="absolute right-0 top-12 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-2xl bg-accent p-4 text-black shadow-2xl">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl leading-none">Your picks</h2>
            {list.length > 0 && <button type="button" onClick={clear} className="label underline">Clear all</button>}
          </div>
          {list.length === 0 ? (
            <p className="mt-3 text-sm leading-6">
              Tap a team on any game that has not started to make your own pick. Once the games finish, your record shows
              here next to the model&apos;s. Picks are saved in this browser only.
            </p>
          ) : (
            <>
              <p className="label mt-1.5">
                {graded.length > 0 ? `You ${you}-${graded.length - you} · Model ${model}-${graded.length - model}` : `${list.length} ${list.length === 1 ? "pick" : "picks"}, none graded yet`}
              </p>
              <ol className="mt-3 max-h-80 space-y-2 overflow-y-auto">
                {list.map((p) => {
                  const r = results[p.id];
                  const done = r?.home_win != null;
                  return (
                    <li key={p.id} className="flex items-center gap-3 rounded-xl bg-black/10 p-2">
                      <span className="grid size-11 shrink-0 place-items-center rounded-lg font-display text-sm" style={blockStyle(p.side)}>{p.side}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold">{p.away} @ {p.home}</div>
                        <div className="label truncate opacity-80">
                          Model {p.modelSide} {Math.round(p.modelP * 100)}% · {done ? (won(p.side, p) ? "You won" : "You lost") : r?.started ? "In play" : p.date.slice(5)}
                        </div>
                      </div>
                      {!r?.started && !done && (
                        <button type="button" onClick={() => remove(p.id)} aria-label={`Remove ${p.away} at ${p.home}`}
                          className="grid size-7 place-items-center rounded-full bg-black/15 text-sm">✕</button>
                      )}
                    </li>
                  );
                })}
              </ol>
            </>
          )}
          <Link href="/#slate" onClick={() => setOpen(false)}
            className="mt-4 block rounded-full bg-black py-2.5 text-center text-sm font-semibold text-white">
            Go to the slate
          </Link>
        </div>
      )}
    </div>
  );
}

/** Find a team by name or abbreviation and open its prediction history. */
export function TeamSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const term = q.trim().toLowerCase();
  const hits = term ? TEAMS.filter((t) => t.name.toLowerCase().includes(term) || t.abbr.toLowerCase().startsWith(term)).slice(0, 6) : [];
  return (
    <form className="relative" role="search"
      onSubmit={(e) => { e.preventDefault(); if (hits[0]) router.push(`/history?team=${hits[0].abbr}`); }}>
      <label className="sr-only" htmlFor="team-search">Search for a team</label>
      <input id="team-search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off"
        onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
        placeholder="Search a team"
        className="h-10 w-full rounded-full bg-track px-4 text-sm text-ink placeholder:text-ink-2 sm:w-44" />
      {focus && hits.length > 0 && (
        <ul className="absolute right-0 top-12 z-40 w-60 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-2xl">
          {hits.map((t) => (
            <li key={t.abbr}>
              <Link href={`/history?team=${t.abbr}`} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm hover:bg-track">
                <span className="grid h-7 w-11 place-items-center rounded-md font-display text-[11px]" style={blockStyle(t.abbr)}>{t.abbr}</span>
                {t.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
