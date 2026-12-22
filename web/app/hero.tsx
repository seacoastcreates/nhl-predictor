import type { Game, Record } from "@/lib/data";
import { blockStyle } from "@/lib/teams";
import { pct } from "./ui";

type TileData =
  | { kind: "pick"; g: Game }
  | { kind: "other"; g: Game }
  | { kind: "stat"; value: string; label: string; bg: string; ink: string }
  | { kind: "slogan" };

const TILE = "flex h-28 shrink-0 flex-col justify-end rounded-2xl p-4 sm:h-44 sm:p-6";
const BIG = "font-display leading-[0.85] text-[4.25rem] sm:text-[7.5rem]";

function HeroTile({ t }: { t: TileData }) {
  if (t.kind === "slogan") {
    return (
      <div className={`${TILE} bg-accent text-black`}>
        <div className="font-display text-2xl leading-[0.95] sm:text-[2.6rem]">Pick.<br />Publish.<br />Get graded.</div>
        <div className="label mt-2 hidden sm:block">NHL win probabilities</div>
      </div>
    );
  }
  if (t.kind === "stat") {
    return (
      <div className={TILE} style={{ background: t.bg, color: t.ink }}>
        <div className={`tnum ${BIG}`}>{t.value}</div>
        <div className="label mt-2">{t.label}</div>
      </div>
    );
  }
  const g = t.g;
  const homePick = g.p_home > 0.5;
  const pick = homePick ? g.home : g.away;
  const other = homePick ? g.away : g.home;
  const status = g.home_win !== null ? "Final" : g.started ? "In progress" : `${g.time_et} ET`;
  if (t.kind === "other") {
    return (
      <a href={`#g-${g.game_id}`} className={`${TILE} w-28 sm:w-40`} style={blockStyle(other)} tabIndex={-1} aria-hidden>
        <div className="font-display text-2xl leading-none sm:text-4xl">{other}</div>
        <div className="label mt-1.5">{pct(1 - Math.max(g.p_home, 1 - g.p_home))}</div>
      </a>
    );
  }
  return (
    <a href={`#g-${g.game_id}`} className={TILE} style={blockStyle(pick)}
      aria-label={`${g.away} at ${g.home}: model picks ${pick}, ${pct(Math.max(g.p_home, 1 - g.p_home))}`}>
      <div className={BIG}>{pick}</div>
      <div className="label mt-2 whitespace-nowrap">
        {pct(Math.max(g.p_home, 1 - g.p_home))} {homePick ? "vs" : "at"} {other} · {status}
      </div>
    </a>
  );
}

/** Three rows of colour blocks drifting sideways: the day's picks, mixed with the record. */
export function Hero({ games, live, backtest }: { games: Game[]; live: Record; backtest: Record }) {
  const hits = Math.round((live.accuracy ?? 0) * live.n);
  const stats: TileData[] = [
    { kind: "slogan" },
    ...(live.n ? [
      { kind: "stat", value: `${hits}-${live.n - hits}`, label: "Live record", bg: "#f4f3ef", ink: "#111" } as const,
      { kind: "stat", value: pct(live.accuracy ?? 0), label: `Winners picked, ${live.n} live games`, bg: "#7d4bd6", ink: "#fff" } as const,
    ] : []),
    { kind: "stat", value: pct(backtest.accuracy ?? 0, 1), label: `Backtest, ${backtest.n.toLocaleString()} games`, bg: "#159a62", ink: "#fff" },
    { kind: "stat", value: `${games.length}`, label: games.length === 1 ? "Game on the slate" : "Games on the slate", bg: "#e8412c", ink: "#fff" },
  ];

  // Deal the games across three rows, then drop one or two stat tiles into each.
  const rows: TileData[][] = [[], [], []];
  games.forEach((g, i) => rows[i % 3].push({ kind: "pick", g }, { kind: "other", g }));
  stats.forEach((s, i) => {
    const row = rows[i % 3];
    row.splice(Math.min(row.length, i < 3 ? 2 : 6), 0, s);
  });

  return (
    <div className="hero space-y-2.5 overflow-hidden border-b border-line py-2.5 sm:space-y-3 sm:py-3">
      {rows.map((row, i) => {
        if (row.length === 0) return null;
        // Enough tiles to span a wide screen, then the whole set twice for the loop.
        const filled: TileData[] = [];
        while (filled.length < 8) filled.push(...row);
        return (
          <div key={i} className={`drift gap-2.5 sm:gap-3 ${i === 1 ? "drift-back" : ""}`}
            style={{ "--drift-time": `${filled.length * (i === 1 ? 11 : 9)}s` } as React.CSSProperties}>
            {filled.map((t, j) => <HeroTile key={`a${j}`} t={t} />)}
            <div className="contents" aria-hidden inert>
              {filled.map((t, j) => <HeroTile key={`b${j}`} t={t} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
