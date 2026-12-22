"use client";

import { useState } from "react";
import type { Drivers, Game } from "@/lib/data";
import { blockStyle } from "@/lib/teams";
import { usePicks } from "./picks";
import { Verdict, pct } from "./ui";

const REASON: { [k in Exclude<keyof Drivers, "out">]: string } = {
  rating: "season rating", form10: "last 10 games", form40: "last 40 games", goalie: "goaltending",
  rest: "rest", lineup: "lineup", home: "home ice",
};

const top = (g: Game) => Math.max(g.p_home, 1 - g.p_home);
const missing = (g: Game) => (g.drivers?.out ? g.drivers.out.home.length + g.drivers.out.away.length : 0);

// Ways to cut the slate. Each tile shows how many games it holds.
const FILTERS: { key: string; label: string; color: string; ink: string; glyph: string; test: (g: Game) => boolean }[] = [
  { key: "all", label: "Every game", color: "#2f6bff", ink: "#fff", glyph: "M4 4h16v16H4z", test: () => true },
  { key: "strong", label: "Strong picks, 65% and up", color: "#159a62", ink: "#fff", glyph: "M12 3l9 18H3z", test: (g) => top(g) >= 0.65 },
  { key: "tossup", label: "Toss-ups, under 55%", color: "#ffd23f", ink: "#111", glyph: "M12 3a9 9 0 100 18 9 9 0 000-18z", test: (g) => top(g) < 0.55 },
  { key: "gap", label: "Model and market 4+ points apart", color: "#e8412c", ink: "#fff", glyph: "M3 12l9-9 9 9-9 9z",
    test: (g) => g.market_p_home !== null && Math.abs(g.p_home - g.market_p_home) >= 0.04 },
  { key: "short", label: "A regular is out", color: "#7d4bd6", ink: "#fff", glyph: "M5 3h14v8a7 7 0 01-14 0z", test: (g) => missing(g) > 0 },
];

/** The three inputs that moved a game's number most, in percentage points for the model's pick. */
function Why({ g }: { g: Game }) {
  if (!g.drivers) return null;
  const sign = g.p_home > 0.5 ? 1 : -1;
  // Near an even game one unit of log-odds is worth about 25 points of probability.
  const parts = (Object.keys(REASON) as (keyof typeof REASON)[])
    .map((k) => ({ label: REASON[k], pts: Math.round(sign * (g.drivers![k] ?? 0) * 25) }))
    .filter((x) => x.pts !== 0)
    .sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts))
    .slice(0, 3);
  const out = g.drivers.out;
  const gone = out ? ([[g.away, out.away], [g.home, out.home]] as const).filter(([, names]) => names.length > 0) : [];
  if (!parts.length && !gone.length) return null;
  return (
    <p className="mt-3 font-serif text-[15px] leading-6 text-ink-2">
      {parts.length > 0 && (
        <>
          <strong className="font-semibold text-ink">Why {g.p_home > 0.5 ? g.home : g.away}.</strong>{" "}
          {parts.map((x, i) => (
            <span key={x.label} className="tnum">
              {i > 0 && ", "}{i === 0 ? x.label[0].toUpperCase() + x.label.slice(1) : x.label} {x.pts > 0 ? "+" : "\u2212"}{Math.abs(x.pts)}
            </span>
          ))}.{" "}
        </>
      )}
      {gone.map(([team, names]) => <span key={team}>{team} without {names.join(", ")}. </span>)}
    </p>
  );
}

function TeamBlock({ g, home }: { g: Game; home: boolean }) {
  const { picks, toggle } = usePicks();
  const abbr = home ? g.home : g.away;
  const p = home ? g.p_home : 1 - g.p_home;
  const score = home ? g.home_score : g.away_score;
  const modelPick = g.p_home > 0.5 === home;
  const mine = picks.find((x) => x.id === g.game_id)?.side === abbr;
  const locked = g.started || g.home_win !== null;
  const body = (
    <>
      <span className="label flex items-center justify-between opacity-80">
        {home ? "Home" : "Away"}
        {mine && <span className="rounded-full bg-black px-1.5 py-0.5 text-[9px] tracking-wider text-white">Your pick</span>}
      </span>
      <span className="mt-1 flex items-baseline justify-between gap-2">
        <span className="font-display text-[2rem] leading-none">{abbr}</span>
        {score !== null && <span className="tnum font-display text-2xl leading-none">{score}</span>}
      </span>
      <span className="tnum mt-1.5 block text-sm font-semibold">{pct(p)}{modelPick && " · model pick"}</span>
    </>
  );
  const cls = `block flex-1 rounded-xl p-3 text-left ${modelPick ? "" : "opacity-55"} ${mine ? "ring-2 ring-white ring-offset-2 ring-offset-surface" : ""}`;
  if (locked) return <div className={cls} style={blockStyle(abbr)}>{body}</div>;
  return (
    <button type="button" className={`${cls} transition hover:opacity-100`} style={blockStyle(abbr)} aria-pressed={mine}
      aria-label={`Pick ${abbr}`}
      onClick={() => toggle({
        id: g.game_id, date: g.game_date, away: g.away, home: g.home, side: abbr,
        modelSide: g.p_home > 0.5 ? g.home : g.away, modelP: top(g),
      })}>
      {body}
    </button>
  );
}

function GameCard({ g }: { g: Game }) {
  const pAway = 1 - g.p_home;
  const homePick = g.p_home > 0.5;
  const final = g.home_win !== null;
  const mkt = g.market_p_home;
  const kal = g.kalshi_p_home;
  return (
    <article id={`g-${g.game_id}`} className="w-[19.5rem] scroll-mt-32 rounded-2xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="label text-ink-2">{final ? `Final${g.overtime ? " (OT/SO)" : ""}` : g.started ? "In progress" : `${g.time_et} ET`}</span>
        <Verdict g={g} />
      </div>
      <div className="flex gap-2">
        <TeamBlock g={g} home={false} />
        <TeamBlock g={g} home />
      </div>
      <div className="relative mt-4 pt-2">
        <div className="flex h-2.5 gap-0.5" title={`Model: ${g.away} ${pct(pAway)}, ${g.home} ${pct(g.p_home)}`}>
          <div className={`rounded-l-full ${homePick ? "bg-track" : "bg-model"}`} style={{ width: pct(pAway, 1) }} />
          <div className={`flex-1 rounded-r-full ${homePick ? "bg-model" : "bg-track"}`} />
        </div>
        {mkt !== null && <div className="absolute top-0 h-[18px] w-0.5 -translate-x-1/2 rounded bg-market" style={{ left: pct(1 - mkt, 1) }} aria-hidden />}
        {kal !== null && <div className="absolute top-[9px] size-2 -translate-x-1/2 rounded-full bg-kalshi ring-2 ring-surface" style={{ left: pct(1 - kal, 1) }} aria-hidden />}
      </div>
      <div className="label mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
        {mkt !== null ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-3 w-0.5 rounded bg-market" />Market {mkt > 0.5 ? g.home : g.away} {pct(Math.max(mkt, 1 - mkt))}
          </span>
        ) : <span>No market price yet</span>}
        {kal !== null && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block size-2 rounded-full bg-kalshi" />Kalshi {kal > 0.5 ? g.home : g.away} {pct(Math.max(kal, 1 - kal))}
          </span>
        )}
      </div>
      <Why g={g} />
    </article>
  );
}

/** Filter tiles with counts, then the day's games as a sideways rail. */
export function Slate({ games }: { games: Game[] }) {
  const [key, setKey] = useState("all");
  const active = FILTERS.find((f) => f.key === key) ?? FILTERS[0];
  const shown = games.filter(active.test);
  const open = games.some((g) => !g.started && g.home_win === null);
  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {FILTERS.map((f) => {
          const n = games.filter(f.test).length;
          const on = f.key === key;
          return (
            <button key={f.key} type="button" onClick={() => setKey(f.key)} aria-pressed={on} disabled={n === 0}
              className={`flex h-24 flex-col justify-between rounded-2xl p-3 text-left transition disabled:opacity-30 ${on ? "ring-2 ring-white ring-offset-2 ring-offset-page" : "opacity-80 hover:opacity-100"}`}
              style={{ background: f.color, color: f.ink }}>
              <span className="flex items-start justify-between">
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden><path d={f.glyph} fill="currentColor" /></svg>
                <span className="tnum font-mono text-xs">{n}</span>
              </span>
              <span className="text-sm font-semibold leading-tight">{f.label}</span>
            </button>
          );
        })}
      </div>
      <p className="label mt-5 text-ink-2">
        {shown.length} of {games.length} games{open ? " · tap a team to make your own pick" : ""} · scroll sideways for more
      </p>
      <div className="rail -mx-5 mt-3 px-5">
        {shown.map((g) => <GameCard key={g.game_id} g={g} />)}
      </div>
    </>
  );
}
